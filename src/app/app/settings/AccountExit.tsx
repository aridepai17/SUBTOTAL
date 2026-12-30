import { useRef, useState } from "react";
import { useIdentity } from "../../../components/Account";
import { useWorkspace, useRepository } from "../../../components/shell/Workspace";
import { Button } from "../../../components/ui/controls";
import { downloadBackup } from "../../../data/local-export";
import { leave } from "../../../data/exit";

export function AccountExit() {
    const { workspace: w, today } = useWorkspace();
    const { email, state } = useIdentity();
    const { applyCommand, deleting, readSnapshot, edits, discardQueue } = useRepository();
    const [action, ask] = useState<"clear" | "delete">();
    const [revision, record] = useState(-1);
    const [reviewed, review] = useState<typeof edits>();
    const [typed, type] = useState("");
    const [busy, wait] = useState(false);
    const lock = useRef(false);
    const [message, say] = useState("");
    const [failed, block] = useState(false);
    const blocked = failed || deleting;
    const title = useRef<HTMLHeadingElement>(null);
    if (w.context.kind !== "account") return null;
    const owner = w.context.ownerId;
    function choose(next?: "clear" | "delete") {
        ask(next);
        type("");
        record(w.revision);
        say("");
        requestAnimationFrame(() => title.current?.focus());
    }
    async function run(intent: "clear" | "delete" | "logout") {
        if (lock.current) return;
        lock.current = true;
        wait(true);
        say("");
        try {
            if (intent === "clear") {
                await applyCommand({
                    type: "managePlans",
                    action: "Delete",
                    date: today,
                    ids: w.plans.map((p) => p.id),
                    workspaceId: w.id,
                    operationId: crypto.randomUUID(),
                    schemaVersion: 1,
                    expectedRevision: revision,
                });
                choose();
                say("Account list cleared.");
                return;
            }
            if (intent === "logout" && navigator.onLine && !blocked) {
                try {
                    await readSnapshot();
                } catch {
                    /* leave rechecks the queue under lock. */
                }
            }
            const result = await leave(
                owner,
                intent === "delete" ? { revision, confirmation: typed } : undefined,
            );
            if (result === "done") return;
            if (result === "pending-edits")
                say(
                    "Sync or resolve your pending edits first. Use Export account JSON to keep a copy.",
                );
            else if (result === "reauth")
                say(
                    "Sign out, then sign back in and confirm deletion within ten minutes.",
                );
            else if (result === "disabled")
                say("Account deletion is unavailable. Contact support.");
            else if (result === "changed")
                say("Your list changed. Reload and review it before confirming.");
            else if (result === "pending") {
                block(true);
                window.dispatchEvent(new Event("online"));
                say(
                    "Deletion pending. Account writes are blocked. Retry deletion to finish.",
                );
            } else throw Error();
        } catch {
            say(
                intent === "clear"
                    ? "Could not confirm the clear. Refresh and review your list."
                    : intent === "delete"
                      ? "Deletion unconfirmed. Check your connection and retry."
                      : "Couldn’t sign out. Please retry.",
            );
        } finally {
            lock.current = false;
            wait(false);
        }
    }
    return (
        <section id="account-data" className="shell-panel" tabIndex={-1}>
            <h2 ref={title} tabIndex={-1}>
                {action === "delete"
                    ? "Delete account?"
                    : action === "clear"
                      ? "Clear account list?"
                      : "Account data"}
            </h2>
            <p>
                {email || owner} · {w.plans.length} subscription
                {w.plans.length === 1 ? "" : "s"}
            </p>
            <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                    try {
                        downloadBackup(w);
                        say("Download requested. Keep your private backup safe.");
                    } catch {
                        say("Export failed. Try again.");
                    }
                }}
            >
                Export account JSON
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => run("logout")}>
                Sign out
            </Button>
            {edits?.length && discardQueue ? (
                <>
                    <p>
                        Unsynced edits stay on this device. Export them for reference
                        before discarding. This private file cannot be imported as a
                        backup.
                    </p>
                    <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => {
                            try {
                                const a = document.createElement("a");
                                a.download = "subtotal-unsynced.json";
                                const url = URL.createObjectURL(
                                    new Blob([JSON.stringify(edits, null, 2)], {
                                        type: "application/json",
                                    }),
                                );
                                a.href = url;
                                a.click();
                                setTimeout(() => URL.revokeObjectURL(url), 1000);
                            } catch {
                                say("Could not export pending edits.");
                            }
                        }}
                    >
                        Export unsynced edits
                    </Button>
                    {reviewed ? (
                        <>
                            <p>
                                Discard all {reviewed.length} pending edits on this
                                device? This cannot be undone.
                            </p>
                            <Button
                                variant="danger"
                                disabled={busy}
                                onClick={async () => {
                                    wait(true);
                                    try {
                                        await discardQueue(reviewed);
                                        say("Pending edits discarded.");
                                    } catch {
                                        say(
                                            "Could not discard. Check the latest pending edits.",
                                        );
                                    } finally {
                                        review(undefined);
                                        wait(false);
                                    }
                                }}
                            >
                                Confirm discard
                            </Button>
                            <Button
                                variant="secondary"
                                disabled={busy}
                                onClick={() => review(undefined)}
                            >
                                Keep edits
                            </Button>
                        </>
                    ) : (
                        <Button
                            disabled={busy}
                            variant="danger"
                            onClick={() => review(edits)}
                        >
                            Discard pending edits
                        </Button>
                    )}
                </>
            ) : null}
            {!action ? (
                <>
                    <Button
                        variant="danger"
                        disabled={
                            busy || blocked || !w.plans.length || state !== "member"
                        }
                        onClick={() => choose("clear")}
                    >
                        Clear list
                    </Button>
                    <Button
                        variant="danger"
                        disabled={busy || state !== "member"}
                        onClick={() => choose("delete")}
                    >
                        {blocked ? "Resume deletion" : "Delete account"}
                    </Button>
                </>
            ) : (
                <>
                    {action === "clear" ? (
                        <p>
                            Remove every synced subscription and its billing history. Your
                            preferences, account and separate browser list will stay. This
                            cannot be undone.
                        </p>
                    ) : (
                        <>
                            <p>
                                Delete your account and all synced history permanently.
                                Your separate browser list, downloaded backups, calendar
                                events and provider subscriptions stay unchanged. Sign in
                                within ten minutes before confirming.
                            </p>
                            <label>
                                Type DELETE to confirm
                                <input
                                    className="block w-full border-2 rounded-lg p-3"
                                    autoComplete="off"
                                    disabled={busy}
                                    value={typed}
                                    onChange={(e) => type(e.target.value)}
                                />
                            </label>
                        </>
                    )}
                    {revision !== w.revision && (
                        <p role="alert">Your list changed. Cancel and review it again.</p>
                    )}
                    <Button
                        variant="danger"
                        disabled={
                            busy ||
                            state !== "member" ||
                            revision !== w.revision ||
                            (action === "delete" && typed !== "DELETE")
                        }
                        onClick={() => run(action)}
                    >
                        {action === "clear"
                            ? "Confirm clear"
                            : blocked
                              ? "Retry deletion"
                              : "Permanently delete account"}
                    </Button>
                    {!blocked && (
                        <Button
                            disabled={busy}
                            variant="secondary"
                            onClick={() => choose()}
                        >
                            Cancel
                        </Button>
                    )}
                </>
            )}
            <p role="status">{busy ? "Working…" : message}</p>
        </section>
    );
}
