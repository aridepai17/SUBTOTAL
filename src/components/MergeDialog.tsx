"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRef, useState } from "react";
import type { Command, Workspace } from "../domain/schema";
import { matches, reconcile, type Choices } from "../data/merge";
import { readSnapshot } from "../data/guest";
import { AccountRequestRejection } from "../data/account";
import { RevisionConflict } from "../data/mutations";
import { money } from "./shell/Views";
import { Button } from "./ui/controls";

export function decisionKey(owner: string, w: Workspace) {
    return ["subtotal-import", owner, w.id, w.revision].join(":");
}
export function MergeDialog({
    local,
    cloud,
    email,
    batch,
    close,
    review,
}: {
    local: Workspace;
    cloud: Workspace;
    email: string;
    batch: (commands: Command[]) => Promise<Workspace>;
    close: () => void;
    review: () => void;
}) {
    const [original] = useState(cloud);
    const [choices, set] = useState<Choices>({});
    const [busy, wait] = useState(false);
    const [error, say] = useState("");
    const pending = useRef<Command[]>([]);
    const [retry, retryOnly] = useState(false);
    const [changed, stale] = useState(false);
    function finish(action: string) {
        if (original.context.kind !== "account") return;
        try {
            localStorage.setItem(decisionKey(original.context.ownerId, local), action);
        } catch {
            /* Ask again if browser storage is blocked. */
        }
        close();
    }
    async function save() {
        if (busy) return;
        wait(true);
        say("");
        try {
            if (!pending.current.length) {
                const latest = await readSnapshot();
                if (latest.id !== local.id || latest.revision !== local.revision) {
                    stale(true);
                    return;
                }
                pending.current = reconcile(local, original, choices);
            }
            if (pending.current.length) await batch(pending.current);
            finish("added");
        } catch (e) {
            if (e instanceof RevisionConflict) stale(true);
            else if (e instanceof AccountRequestRejection && e.safeToRevise && !retry) {
                pending.current = [];
                retryOnly(false);
                say(e.message);
            } else if (pending.current.length) {
                retryOnly(true);
                say(
                    (e instanceof AccountRequestRejection ? e.message + " " : "") +
                        "Could not confirm the import. Retry to check the same request.",
                );
            } else say(e instanceof Error ? e.message : "Could not read browser data.");
        } finally {
            wait(false);
        }
    }
    return (
        <Dialog.Root
            open
            onOpenChange={(open) => {
                if (!open && !busy) close();
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="ui-shade" />
                <Dialog.Content
                    className="ui-modal ui-editor p-5 grid gap-4 overflow-auto break-words"
                    style={{ maxHeight: "90dvh" }}
                >
                    <Dialog.Title>Review browser subscriptions</Dialog.Title>
                    <Dialog.Description>
                        {local.plans.length} in this browser · {original.plans.length} in{" "}
                        {email}. The browser copy stays on this device. Other people using
                        this browser can still see it.
                    </Dialog.Description>
                    {!original.plans.length && local.currency !== original.currency && (
                        <p>
                            Adding these plans sets your empty account to {local.currency}
                            .
                        </p>
                    )}
                    {matches(local, original).map(({ plan, match, candidates }) => (
                        <div key={plan.id}>
                            <strong>{plan.name}</strong> ·{" "}
                            {money(plan.prices.at(-1)!.amountMinor, local.currency)} ·{" "}
                            {plan.schedules.at(-1)?.cycle} ·{" "}
                            {plan.schedules.at(-1)?.anchor}
                            {!candidates.length && (
                                <label className="flex min-h-11 items-center gap-2">
                                    <input
                                        type="checkbox"
                                        checked={choices[plan.id] !== "skip"}
                                        disabled={busy || retry}
                                        onChange={(event) =>
                                            set({
                                                ...choices,
                                                [plan.id]: event.target.checked
                                                    ? "both"
                                                    : "skip",
                                            })
                                        }
                                    />
                                    Include {plan.name} in this import
                                </label>
                            )}
                            {candidates.length > 0 && (
                                <fieldset disabled={busy || retry}>
                                    <legend>
                                        {match?.originId === plan.originId
                                            ? "Same origin"
                                            : candidates.length > 1
                                              ? "Several similar subscriptions - keep both to import without replacing any"
                                              : "Similar subscription"}
                                    </legend>
                                    {candidates.map((candidate) => (
                                        <p key={candidate.id} className="break-words">
                                            {candidate.name} in your account ·{" "}
                                            {money(
                                                candidate.prices.at(-1)!.amountMinor,
                                                original.currency,
                                            )}{" "}
                                            · {candidate.schedules.at(-1)?.cycle} ·{" "}
                                            {candidate.schedules.at(-1)?.anchor}
                                            {candidate.paymentNickname && (
                                                <> · {candidate.paymentNickname}</>
                                            )}
                                            {candidate.notes && <> · {candidate.notes}</>}
                                        </p>
                                    ))}
                                    {(["local", "account", "both"] as const)
                                        .filter(
                                            (value) =>
                                                value !== "local" ||
                                                candidates.length === 1,
                                        )
                                        .map((value) => (
                                            <label
                                                className="flex min-h-11 items-center gap-2"
                                                key={value}
                                            >
                                                <input
                                                    type="radio"
                                                    name={plan.id}
                                                    checked={choices[plan.id] === value}
                                                    onChange={() =>
                                                        set({
                                                            ...choices,
                                                            [plan.id]: value,
                                                        })
                                                    }
                                                />
                                                {value === "local"
                                                    ? "Use browser version"
                                                    : value === "account"
                                                      ? candidates.length > 1
                                                          ? "Keep account versions"
                                                          : "Use account version"
                                                      : "Keep both"}
                                            </label>
                                        ))}
                                </fieldset>
                            )}
                        </div>
                    ))}
                    {error && <p role="alert">{error}</p>}
                    {changed ? (
                        <>
                            <p role="alert">A list changed. Review both lists again.</p>
                            <Button onClick={review}>Review again</Button>
                        </>
                    ) : (
                        <Button disabled={busy} onClick={save}>
                            {busy
                                ? "Saving…"
                                : retry
                                  ? "Retry import"
                                  : "Add them to my account"}
                        </Button>
                    )}
                    {!retry && (
                        <Button
                            variant="secondary"
                            disabled={busy}
                            onClick={() => finish("kept")}
                        >
                            Keep my account list only
                        </Button>
                    )}
                    <Dialog.Close disabled={busy} className="min-h-11 underline">
                        Decide later
                    </Dialog.Close>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
