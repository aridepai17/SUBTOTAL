import { command, type Workspace } from "../domain/schema";
import { offlineEdit, type Edit } from "./conflicts";
import { z } from "zod";

export type Queue = { items: Edit[]; reviewTail?: boolean; review: boolean };
export type SyncStatus = {
    count: number;
    edits?: Edit[];
    conflict?: Edit;
    failed?: boolean;
};
const schema = z.strictObject({
    items: z.array(command.transform(offlineEdit)),
    reviewTail: z.boolean().optional(),
    review: z.boolean(),
});
export function checkedQueue(raw: unknown, w: Workspace, owner: string): Queue {
    const q = schema.parse(raw);
    if (
        w.context.kind !== "account" ||
        w.context.ownerId !== owner ||
        q.items.some((c) => c.workspaceId !== w.id)
    )
        throw Error("Different account or workspace");
    return q;
}

// Serialize read, replay and acknowledgement across tabs. Never hold an
// IndexedDB transaction open across a network request.
export async function exclusive<T>(owner: string, work: () => Promise<T>): Promise<T> {
    return await navigator.locks.request("subtotal-sync-" + owner, work);
}
// Keep exit generations in the existing store under a key that cannot be an owner UUID.
function entry(key: string, write?: Queue | string) {
    return new Promise<unknown>((resolve, reject) => {
        const open = indexedDB.open("subtotal-member-outbox", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("pending");
        open.onerror = () => reject(open.error);
        open.onblocked = () => reject(Error("Storage blocked"));
        open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction(
                "pending",
                write !== undefined ? "readwrite" : "readonly",
                {
                    durability: "strict",
                },
            );
            const store = tx.objectStore("pending");
            const req =
                write !== undefined
                    ? typeof write === "string" || write.items.length
                        ? store.put(write, key)
                        : store.delete(key)
                    : store.get(key);
            tx.onabort = () => reject(tx.error);
            tx.oncomplete = () => resolve(req.result);
            db.close();
        };
    });
}
export async function outbox(owner: string, write?: Queue) {
    return (await entry(owner, write)) ?? { items: [], review: false };
}
export async function exitGeneration(owner: string, write?: string) {
    const value = await entry("exit:" + owner, write);
    if (write !== undefined) return write;
    return z.string().parse(value ?? "");
}
export async function hasPending(owner: string) {
    return schema.parse(await outbox(owner)).items.length > 0;
}
