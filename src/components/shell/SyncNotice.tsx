import { useState } from "react";
import type { Workspace } from "../../domain/schema";
import type { SyncStatus } from "../../data/outbox";
import { comparison } from "../../data/conflicts";
import { money } from "./Views";
import { Button } from "../ui/controls";

export function SyncNotice({
    sync,
    workspace,
    resolve,
}: {
    sync: SyncStatus;
    workspace: Workspace;
    resolve: (id: string, revision: number, local: boolean) => Promise<void>;
}) {
    const [busy, setBusy] = useState(false);
    const [error, say] = useState("");
    const c = sync.conflict;
    if (!sync.count) return null;
    const diff = c && comparison(workspace, c);
    async function decide(local: boolean) {
        if (!c || busy) return;
        setBusy(true);
        say("");
        try {
            await resolve(c.operationId, workspace.revision, local);
        } catch {
            say("Could not finish syncing. Check the current values and try again.");
        } finally {
            setBusy(false);
        }
    }
    return (
        <section aria-label="Pending changes" className="my-4 rounded-xl border-2 p-4">
            <p role="status" className="font-bold">
                {sync.count} pending {sync.count === 1 ? "change" : "changes"} · Saved on
                this device
            </p>
            {sync.failed && (
                <p>
                    Sync interrupted. Your edits are queued.{" "}
                    <Button onClick={() => window.dispatchEvent(new Event("online"))}>
                        Retry sync
                    </Button>
                </p>
            )}
            {diff && (
                <>
                    <h2 className="mt-3 font-bold">Review changes before syncing</h2>
                    <p>
                        {diff.deleted
                            ? "This subscription was deleted on another device."
                            : "The account changed. Compare both versions before choosing."}{" "}
                        Remaining changes will wait.
                    </p>
                    <div className="my-3 grid gap-3 sm:grid-cols-2">
                        {[diff.local, diff.remote].map((value, i) => (
                            <div className="min-w-0" key={i}>
                                <strong>{i ? "Current account" : "Your edit"}</strong>
                                <p>
                                    {value && "name" in value
                                        ? value.name
                                        : value
                                          ? "Preferences"
                                          : "No subscription"}
                                </p>
                                {value && (
                                    <>
                                        <div className="break-words text-sm">
                                            {"prices" in value ? (
                                                <>
                                                    <p>
                                                        {value.category} ·{" "}
                                                        {value.schedules.at(-1)?.cycle}
                                                    </p>
                                                    {value.prices.map((price) => (
                                                        <p key={price.effectiveFrom}>
                                                            {money(
                                                                price.amountMinor,
                                                                !i && c.type === "putPlan"
                                                                    ? c.currency
                                                                    : workspace.currency,
                                                            )}{" "}
                                                            from {price.effectiveFrom}
                                                        </p>
                                                    ))}
                                                    <p>{value.paymentNickname}</p>
                                                    <p>{value.notes}</p>
                                                </>
                                            ) : (
                                                <p>
                                                    {value.weekStartsOn} ·{" "}
                                                    {value.dateFormat} · {value.alertDays}{" "}
                                                    days
                                                </p>
                                            )}
                                        </div>
                                        <details>
                                            <summary className="cursor-pointer">
                                                Full details
                                            </summary>
                                            <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all text-xs">
                                                {JSON.stringify(
                                                    value,
                                                    (key, v) =>
                                                        [
                                                            "id",
                                                            "workspaceId",
                                                            "originId",
                                                        ].includes(key)
                                                            ? undefined
                                                            : v,
                                                    2,
                                                )}
                                            </pre>
                                        </details>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button disabled={busy} onClick={() => decide(false)}>
                            Discard this edit
                        </Button>
                        <Button
                            disabled={
                                busy ||
                                (c.type === "putPlan" &&
                                    c.currency !== workspace.currency)
                            }
                            onClick={() => decide(true)}
                        >
                            {diff.deleted ? "Recreate subscription" : "Use my version"}
                        </Button>
                    </div>
                    {error && <p role="alert">{error}</p>}
                </>
            )}
        </section>
    );
}
