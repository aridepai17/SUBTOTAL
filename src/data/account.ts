import {
    checkedQueue,
    exclusive,
    exitGeneration,
    outbox,
    type SyncStatus,
    type Queue,
} from "./outbox";
import { StorageFailure } from "./guest";
import { offlineEdit, replacement } from "./conflicts";
import { workspace, type Command, type Workspace } from "../domain/schema";
import { project, RevisionConflict } from "./mutations";

// A rejection on the first transport attempt can be revised. Once a response
// has been lost, a later rejection cannot tell us whether the original committed.
export class AccountRequestRejection extends RangeError {
    constructor(
        readonly status: 413 | 429,
        readonly safeToRevise: boolean,
    ) {
        super(
            status === 413
                ? "This edit is too large. Try a smaller batch."
                : "Too many requests. Wait a minute and retry.",
        );
    }
}

export function expand(w: Workspace, c: Command): Command[] {
    if (c.type === "restoreGuest" || w.context.kind !== "account")
        throw Error("Account required");
    if (c.expectedRevision !== w.revision) throw new RevisionConflict(w);
    const next = project(w, c);
    if (c.type !== "managePlans") return [c];
    return c.ids.map((id, i) => {
        const envelope = {
            schemaVersion: c.schemaVersion,
            workspaceId: w.id,
            operationId: i ? crypto.randomUUID() : c.operationId,
            expectedRevision: w.revision + i,
        };
        const plan = next.plans.find((p) => p.id === id);
        return plan
            ? {
                  ...envelope,
                  type: "putPlan",
                  currency: w.currency,
                  plan: { ...plan, revision: w.plans.find((p) => p.id === id)!.revision },
              }
            : { ...envelope, type: "deletePlan", planId: id };
    });
}

export function account(
    owner: string,
    publish: (w: Workspace) => void,
    canWrite: () => boolean,
    status?: (state: SyncStatus) => void,
    onDeletion?: () => void,
) {
    let deleting = false;
    let closed = false;
    let stopped = false;
    let lifetime = 0;
    let generation: string | undefined;
    function requireOpen() {
        if (closed || stopped)
            throw Error("Account workspace closed. Reopen it before saving.");
    }
    const pending = new Map<string, { fingerprint: string; commands: Command[] }>();
    function requireVerified() {
        requireOpen();
        if (deleting || !canWrite()) throw Error("Verify your account before saving.");
    }
    let checkingSession = false;
    let current: Workspace | undefined;
    let channel: BroadcastChannel | undefined;
    async function request(commands?: Command[]) {
        requireOpen();
        const body = JSON.stringify({
            owner,
            zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            commands,
        });
        for (let attempt = 0; ; attempt++) {
            if (commands) requireVerified();
            try {
                const response = await fetch("/auth/workspace", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body,
                    signal: AbortSignal.timeout(30000),
                });
                if (response.status >= 500) throw Error("Account unavailable");
                if (response.status === 401 && !checkingSession) {
                    checkingSession = true;
                    window.dispatchEvent(new Event("subtotal-session"));
                }
                if (response.status === 429 || response.status === 413)
                    throw new AccountRequestRejection(response.status, attempt === 0);
                if (response.status === 400) throw new RangeError("Invalid edit");
                if (!response.ok && response.status !== 409)
                    throw new RangeError("Request rejected");
                checkingSession = false;
                const w = workspace.parse(await response.json());
                requireOpen();
                if (w.context.kind !== "account" || w.context.ownerId !== owner)
                    throw new RangeError("Owner changed");
                if (response.headers?.get("Subtotal-Deletion") === "pending") {
                    deleting = true;
                    onDeletion?.();
                }
                if (!current || current.id !== w.id || current.revision < w.revision) {
                    current = w;
                    if (!status) publish(w);
                }
                if (response.status === 409) throw new RevisionConflict(current);
                return current;
            } catch (e) {
                if (
                    !commands ||
                    attempt ||
                    e instanceof RevisionConflict ||
                    e instanceof RangeError
                )
                    throw e;
            }
        }
    }
    async function batch(commands: Command[]) {
        const w = await request(commands);
        channel?.postMessage(w.revision);
        return w;
    }
    function lock<T>(work: () => Promise<T>) {
        const started = lifetime;
        if (!status) return work();
        return exclusive(owner, async () => {
            requireOpen();
            if (started !== lifetime) throw Error("Account workspace closed.");
            const latest = await exitGeneration(owner);
            requireOpen();
            if (started !== lifetime) throw Error("Account workspace closed.");
            if (generation !== undefined && generation !== latest) {
                closed = true;
                pending.clear();
                current = undefined;
                requireOpen();
            }
            generation = latest;
            return work();
        });
    }
    async function load(w: Workspace) {
        return status
            ? checkedQueue(await outbox(owner), w, owner)
            : { items: [], review: false };
    }
    function show(q: Queue, failed = false) {
        status?.({
            count: q.items.length,
            edits: structuredClone(q.items),
            conflict: q.review ? q.items[0] : undefined,
            failed,
        });
    }
    async function persist(q: Queue) {
        requireOpen();
        await outbox(owner, q);
        // The message is only an invalidation. Receivers read their own owner-scoped
        // queue under the same lock, without receiving any subscription data.
        try {
            channel?.postMessage("queue");
        } catch {
            // Foreground refresh and polling cover unavailable messaging.
        }
    }
    function queuedView(w: Workspace, q: Queue) {
        if (q.review) return w;
        return q.items.reduce((view, edit) => {
            if (edit.expectedRevision !== view.revision) throw new RevisionConflict(view);
            return project(view, edit);
        }, w);
    }
    function publishQueued(w: Workspace, q: Queue) {
        show(q);
        try {
            const view = queuedView(w, q);
            publish(view);
            return view;
        } catch (error) {
            // A different tab may have a newer confirmed snapshot. Keep the
            // confirmed view until the server determines whether replay is safe.
            publish(w);
            throw error;
        }
    }
    function refreshQueued() {
        return lock(async () => {
            if (!current || navigator.onLine) return;
            publishQueued(current, await load(current));
        });
    }
    async function replay(q: Queue) {
        while (q.items.length && !q.review) {
            try {
                await batch([q.items[0]]);
            } catch (error) {
                if (
                    error instanceof RevisionConflict ||
                    (error instanceof RangeError && error.message === "Invalid edit")
                ) {
                    q.review = true;
                    await persist(q);
                    break;
                }
                show(q, true);
                throw error;
            }
            const rest: Queue = {
                items: q.items.slice(1),
                review: !!q.reviewTail && q.items.length > 1,
            };
            await persist(rest);
            q = rest;
        }
        show(q);
        return current!;
    }
    async function refreshAccount() {
        const w = await request();
        if (!status) return w;
        const q = await load(w);
        show(q);
        if (deleting || !canWrite()) return w;
        return replay(q);
    }
    function sync() {
        return lock(async () => {
            try {
                return await refreshAccount();
            } finally {
                if (status && current && canWrite()) publish(current);
            }
        });
    }
    async function online(c: Command) {
        requireVerified();
        if (!current) throw Error("Account unavailable");
        const fingerprint = JSON.stringify(c);
        let operation = pending.get(c.operationId);
        if (operation && operation.fingerprint !== fingerprint)
            throw Error("Operation ID already used for a different command.");
        if (!operation) {
            operation = {
                fingerprint,
                commands: structuredClone(expand(current, c)),
            };
            pending.set(c.operationId, operation);
        }
        const saved = await batch(operation.commands);
        pending.delete(c.operationId);
        return saved;
    }
    return {
        batch: (commands: Command[]) =>
            lock(async () => {
                if (!current || (await load(current)).items.length)
                    throw Error("Sync pending edits first");
                try {
                    return await batch(commands);
                } finally {
                    if (status && current) publish(current);
                }
            }),
        readSnapshot: sync,
        discardQueue: (reviewed: Queue["items"]) =>
            lock(async () => {
                if (!current || !status) throw Error("Account unavailable");
                const q = await load(current);
                if (
                    !reviewed.length ||
                    JSON.stringify(q.items) !== JSON.stringify(reviewed)
                ) {
                    show(q);
                    throw Error("Pending edits changed");
                }
                const empty = { items: [], review: false };
                await persist(empty);
                show(empty);
                publish(current);
            }),
        resolve: (id: string, revision: number, useLocal: boolean) =>
            lock(async () => {
                requireVerified();
                const w = await request();
                publish(w);
                const q = await load(w);
                const head = q.items[0];
                if (!q.review || head?.operationId !== id || revision !== w.revision) {
                    show(q);
                    throw new RevisionConflict(w);
                }
                requireVerified();
                if (useLocal) {
                    // Keep later drafts under review even if their numeric revisions happen to match.
                    const chosen = replacement(w, head);
                    q.items[0] = chosen;
                    if (
                        head.type === "putPlan" &&
                        chosen.type === "putPlan" &&
                        chosen.plan.id !== head.plan.id
                    ) {
                        for (const later of q.items.slice(1)) {
                            if (
                                later.type === "putPlan" &&
                                later.plan.id === head.plan.id
                            ) {
                                later.plan.id = chosen.plan.id;
                                later.plan.originId = chosen.plan.originId;
                            }
                        }
                    }
                    q.review = false;
                    q.reviewTail = true;
                } else {
                    q.items.shift();
                    q.review = !!q.items.length;
                }
                await persist(q);
                try {
                    await replay(q);
                } finally {
                    if (current) publish(current);
                }
            }),
        applyCommand: (c: Command) =>
            lock(async () => {
                if (!current) throw Error("Account unavailable");
                const q = await load(current).catch((error) => {
                    throw new StorageFailure(error, c);
                });
                requireOpen();
                if (deleting) throw Error("Deletion pending");
                if (status && !navigator.onLine) {
                    const edit = offlineEdit(c);
                    const view = publishQueued(current, q);
                    if (q.review || pending.has(c.operationId))
                        throw Error("Resolve pending changes first");
                    if (c.expectedRevision !== view.revision)
                        throw new RevisionConflict(view);
                    const next = project(view, edit);
                    q.items.push(edit);
                    await persist(q).catch((error) => {
                        throw new StorageFailure(error, c);
                    });
                    show(q);
                    publish(next);
                    return next;
                }
                if (q.items.length) throw Error("Sync pending edits first");
                try {
                    return await online(c);
                } finally {
                    if (status && current) publish(current);
                }
            }),
        watch(report: (failed: boolean) => void) {
            stopped = false;
            const refresh = (message?: MessageEvent | Event) => {
                if (!navigator.onLine) {
                    if (status && (message?.type === "message" || !document.hidden))
                        void refreshQueued().catch(() => report(true));
                } else if (!document.hidden && canWrite()) {
                    void sync().then(
                        () => report(false),
                        () => report(true),
                    );
                }
            };
            try {
                channel = new BroadcastChannel("subtotal-account-" + owner);
                channel.onmessage = refresh;
            } catch {
                /* Polling also covers other devices. */
            }
            const timer = setInterval(refresh, 30000);
            window.addEventListener("subtotal-verified", refresh);
            window.addEventListener("pageshow", refresh);
            window.addEventListener("offline", refresh);
            document.addEventListener("visibilitychange", refresh);
            return () => {
                stopped = true;
                lifetime++;
                clearInterval(timer);
                channel?.close();
                channel = undefined;
                window.removeEventListener("subtotal-verified", refresh);
                window.removeEventListener("pageshow", refresh);
                window.removeEventListener("offline", refresh);
                document.removeEventListener("visibilitychange", refresh);
            };
        },
    };
}
