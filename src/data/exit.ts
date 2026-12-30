import type { useClerk } from "@clerk/nextjs";
import { exclusive, exitGeneration, hasPending } from "./outbox";
import { exportKey } from "./local-export";

let sdk: ReturnType<typeof useClerk> | undefined;
export function registerClerk(client: typeof sdk) {
    sdk = client;
}
export const exitKey = "subtotal-exit";
export const memberKey = (owner: string) => "subtotal-workspace:" + owner;
export async function leave(
    owner: string,
    deletion?: { revision: number; confirmation: string },
) {
    return exclusive(owner, async () => {
        if (await hasPending(owner)) return "pending-edits";
        // Persist the fence before the network call while no other repository can
        // hold the owner lock. A lost response must not authorize stale writes.
        const previous = await exitGeneration(owner);
        await exitGeneration(owner, crypto.randomUUID());
        const sessionId = sdk?.session?.id;
        const res = await fetch(deletion ? "/api/account" : "/auth/session", {
            method: deletion ? "DELETE" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ owner, ...deletion }),
            signal: AbortSignal.timeout(30000),
        });
        const data = await res.json();
        if (!res.ok || data.state !== (deletion ? "deleted" : "guest")) {
            // An explicit rejection keeps the mounted repository usable.
            await exitGeneration(owner, previous);
            return String(data.error || "retry");
        }
        // The lock has already established that this owner has no queued data.
        try {
            const workspace = localStorage.getItem(memberKey(owner));
            if (workspace) localStorage.removeItem(exportKey(workspace));
            localStorage.removeItem(memberKey(owner));
            for (const key of Object.keys(localStorage))
                if (key.startsWith("subtotal-import:" + owner + ":"))
                    localStorage.removeItem(key);
            localStorage.setItem(exitKey, crypto.randomUUID());
        } catch {
            /* Storage may be disabled. */
        }
        try {
            const channel = new BroadcastChannel(exitKey);
            channel.postMessage("exit");
            channel.close();
        } catch {
            /* Storage events also notify peers. */
        }
        window.dispatchEvent(new Event(exitKey));
        // The server already revoked the session. Clear the SDK's browser state
        // without signing out a different session acquired in another tab.
        if (sessionId && sdk?.session?.id === sessionId) {
            try {
                await sdk.signOut({ sessionId, redirectUrl: "/" });
            } catch {
                // The provider may already have removed this session.
            }
        }
        location.replace("/");
        return "done";
    });
}
