import { workspace, type Command, type Workspace } from "../domain/schema";
import { project, RevisionConflict } from "./mutations";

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
) {
    const pending = new Map<string, { fingerprint: string; commands: Command[] }>();
    function requireVerified() {
        if (!canWrite()) throw Error("Verify your account before saving.");
    }
    let current: Workspace | undefined;
    let channel: BroadcastChannel | undefined;
    async function request(commands?: Command[]) {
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
                if (!response.ok && response.status !== 409)
                    throw new RangeError("Request rejected");
                const w = workspace.parse(await response.json());
                if (w.context.kind !== "account" || w.context.ownerId !== owner)
                    throw new RangeError("Owner changed");
                if (!current || current.id !== w.id || current.revision < w.revision) {
                    current = w;
                    publish(w);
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
    return {
        batch,
        readSnapshot: () => request(),
        async applyCommand(c: Command) {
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
        },
        watch(report: (failed: boolean) => void) {
            const refresh = () => {
                if (!document.hidden)
                    void request().then(
                        () => report(false),
                        () => report(true),
                    );
            };
            try {
                channel = new BroadcastChannel("subtotal-account-" + owner);
                channel.onmessage = refresh;
            } catch {
                /* Polling also covers other devices. */
            }
            const timer = setInterval(refresh, 30000);
            window.addEventListener("online", refresh);
            window.addEventListener("pageshow", refresh);
            document.addEventListener("visibilitychange", refresh);
            return () => {
                clearInterval(timer);
                channel?.close();
                channel = undefined;
                window.removeEventListener("online", refresh);
                window.removeEventListener("pageshow", refresh);
                document.removeEventListener("visibilitychange", refresh);
            };
        },
    };
}
