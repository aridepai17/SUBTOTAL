import { observe, notify } from "./sync";
import { command, workspace, type Command, type Workspace } from "../domain/schema";
import { todayIn } from "../domain/billing-clock";
import { DuplicatePlan, applyLocal, RevisionConflict } from "./mutations";

const database = "subtotal-guest";
const records = "snapshots",
    receipts = "operations",
    key = "guest";

export class StorageFailure extends Error {
    constructor(
        readonly cause: unknown,
        readonly draft?: Command,
    ) {
        super(
            draft
                ? "Changes could not be saved. Export the draft or retry."
                : "Cannot read guest storage. Retry without clearing browser data.",
        );
    }
}

function connect(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(database, 1);
        let blocked = false;
        request.onblocked = () => {
            blocked = true;
            reject(new Error("Close other Subtotal tabs and retry"));
        };
        request.onupgradeneeded = () => {
            if (blocked) {
                request.transaction?.abort();
                return;
            }
            request.result.createObjectStore(records);
            request.result.createObjectStore(receipts);
        };
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
            const db = request.result;
            if (blocked) {
                db.close();
                return;
            }
            db.onversionchange = () => db.close();
            resolve(db);
        };
    });
}

function empty(): Workspace {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return workspace.parse({
        schemaVersion: 1,
        id: crypto.randomUUID(),
        revision: 0,
        context: { kind: "guest" },
        currency: "USD",
        timeZone,
        trackingStart: todayIn(timeZone),
        preferences: { weekStartsOn: "sunday", dateFormat: "day-first", alertDays: 2 },
        plans: [],
    });
}

function decode(raw: unknown) {
    const w = workspace.parse(raw);
    if (
        w.context.kind !== "guest" ||
        w.plans.some((p) => p.revision === 0 || p.revision > w.revision)
    )
        throw new Error("Invalid guest snapshot");
    return w;
}

// No awaited work inside the transaction. IndexedDB serializes competing writers.
function transact(db: IDBDatabase, draft?: Command): Promise<Workspace> {
    return new Promise((resolve, reject) => {
        const tx = db.transaction([records, receipts], "readwrite");
        const store = tx.objectStore(records);
        const log = tx.objectStore(receipts);
        const read = store.get(key);
        const replay = draft ? log.get(draft.operationId) : null;
        let result: Workspace;
        let failure: unknown;
        let changed = false;
        tx.oncomplete = () => {
            resolve(result);
            if (changed) notify();
        };
        tx.onabort = () => reject(failure ?? tx.error);
        function apply() {
            try {
                if (read.result === undefined) {
                    if (draft) throw new Error("Guest snapshot missing");
                    result = empty();
                    store.add(result, key);
                    return;
                }
                const current = decode(read.result);
                if (draft && draft.workspaceId !== current.id)
                    throw new Error("Wrong guest workspace");
                if (!draft || replay?.result !== undefined) {
                    result = current;
                    return;
                }
                result = applyLocal(current, draft);
                store.put(result, key);
                log.add(result.revision, draft.operationId);
                changed = true;
            } catch (error) {
                failure = error;
                tx.abort();
            }
        }
        // Requests complete in issue order.
        (replay ?? read).onsuccess = apply;
    });
}

async function run(draft?: Command) {
    let db: IDBDatabase | undefined;
    try {
        db = await connect();
        return await transact(db, draft);
    } catch (error) {
        if (error instanceof RevisionConflict || error instanceof DuplicatePlan)
            throw error;
        throw new StorageFailure(error, draft);
    } finally {
        db?.close();
    }
}

export const readSnapshot = () => run();
export const applyCommand = (input: Command) => run(command.parse(input));

export function exportDraft(error: StorageFailure) {
    if (!error.draft) throw new Error("No draft available");
    return new Blob([JSON.stringify({ schemaVersion: 1, draft: error.draft })], {
        type: "application/json",
    });
}

// Bypass schema decoding for recovery only. Never replace unreadable records.
export async function exportRecovery() {
    const db = await connect();
    try {
        const raw = await new Promise<unknown>((resolve, reject) => {
            const read = db.transaction(records).objectStore(records).get(key);
            read.onerror = () => reject(read.error);
            read.onsuccess = () => resolve(read.result);
        });
        if (raw === undefined) throw new Error("No snapshot available");
        return new Blob([JSON.stringify(raw)], { type: "application/json" });
    } finally {
        db.close();
    }
}

export function subscribe(
    receive: (snapshot: Workspace) => void,
    failed: (error: unknown) => void,
) {
    return observe(readSnapshot, receive, failed);
}

// A public preview must never initialize a guest database on a first visit.
export function observePreferences(receive: (value: Workspace["preferences"]) => void) {
    return observe(
        async () => {
            const databases = await indexedDB.databases();
            if (!databases.some((db) => db.name === database))
                throw Error("No guest workspace");
            return readSnapshot();
        },
        (w) => receive(w.preferences),
        () => {},
    );
}
