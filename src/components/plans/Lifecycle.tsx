"use client";
import { displayDate } from "../../domain/preferences";

import * as Dialog from "@radix-ui/react-dialog";
import { useState, useRef } from "react";
import {
    cancellation,
    undoCancellation,
    cancellationPreview,
    restartPlan,
    renewal,
} from "../../domain/lifecycle";
import type { Command, Plan, Workspace } from "../../domain/schema";
import { useRepository } from "../../components/shell/Workspace";
import { money } from "../shell/Views";
import { Button } from "../ui/controls";

export function lifecycleAction(p: Plan, today: string) {
    const stop = cancellation(p);
    if (stop) return stop.startsOn <= today ? "Restart" : "Undo cancellation";
    return p.lifecycle.some(
        (b) => b.kind === "cancelled" && b.endsBefore && b.endsBefore > today,
    )
        ? null
        : "Mark as cancelled";
}
type Props = { plan: Plan; workspace: Workspace; today: string };
export function LifecycleActions(props: Props) {
    const { plan: p, today } = props;
    const action = lifecycleAction(p, today);
    const [mode, set] = useState<"help" | "edit">();
    const trigger = useRef<HTMLButtonElement | null>(null);
    const stop = cancellation(p);
    const restart = p.lifecycle.find(
        (b) => b.kind === "cancelled" && b.endsBefore && b.endsBefore > today,
    );
    return (
        <>
            {stop && (
                <span>
                    Tracking stops on{" "}
                    {displayDate(stop.startsOn, props.workspace.preferences.dateFormat)}
                </span>
            )}
            {restart && (
                <span>
                    Restarts{" "}
                    {displayDate(
                        restart.endsBefore!,
                        props.workspace.preferences.dateFormat,
                    )}
                </span>
            )}
            {action && (
                <Button
                    variant="secondary"
                    onClick={(e) => {
                        trigger.current = e.currentTarget;
                        set("edit");
                    }}
                >
                    {action}
                </Button>
            )}
            <Button
                variant="text"
                onClick={(e) => {
                    trigger.current = e.currentTarget;
                    set("help");
                }}
            >
                How to cancel
            </Button>
            {mode && (
                <LifecycleDialog
                    {...props}
                    help={mode === "help"}
                    close={() => {
                        set(undefined);
                        requestAnimationFrame(() => {
                            (trigger.current?.isConnected
                                ? trigger.current
                                : document.querySelector("h1")
                            )?.focus();
                        });
                    }}
                />
            )}
        </>
    );
}
export function LifecycleDialog(
    props: Props & { help?: boolean; close: (saved?: Workspace) => void },
) {
    const { applyCommand, readSnapshot } = useRepository();
    const [{ plan: p, workspace: w, today }] = useState(props);
    const action = lifecycleAction(p, today);
    const restart = action === "Restart";
    const undo = action === "Undo cancellation";
    const [help, guide] = useState(!!props.help);
    const [date, choose] = useState(restart ? "" : today);
    const [amount, enter] = useState("");
    const [approved, approve] = useState(false);
    const [error, fail] = useState("");
    const [saving, lock] = useState(false);
    const busy = useRef(false);
    const [pending, remember] = useState<Extract<Command, { type: "putPlan" }>>();
    const stale =
        props.plan.revision !== p.revision ||
        props.today !== today ||
        props.workspace.id !== w.id;
    function display(r?: { date: string; amountMinor: number }) {
        return r
            ? displayDate(r.date, w.preferences.dateFormat) +
                  " · " +
                  money(r.amountMinor, w.currency)
            : "None";
    }
    function preview() {
        if (undo) {
            const record = undoCancellation(p, today);
            return {
                record,
                description: (
                    <p>
                        Keep any active pause. Next renewal from the cancellation date ·{" "}
                        {display(renewal(w, record, cancellation(p)!.startsOn))}
                    </p>
                ),
                removed: [],
            };
        }
        if (restart) {
            const record = restartPlan(w, p, today, date, amount);
            return {
                record,
                description: (
                    <p>
                        First payment · {display(renewal(w, record, date))} ·{" "}
                        {record.schedules.at(-1)!.cycle}. This replaces scheduled prices
                        and billing dates from restart onward.
                    </p>
                ),
                removed: [],
            };
        }
        const result = cancellationPreview(w, p, today, date);
        return {
            ...result,
            description: (
                <>
                    <p>Last included renewal · {display(result.last)}</p>
                    <p>First excluded renewal · {display(result.first)}</p>
                    <p>All later renewals are excluded until restart.</p>
                </>
            ),
        };
    }
    let change: ReturnType<typeof preview> | undefined;
    let problem = "";
    try {
        if (action && !help) change = preview();
    } catch (e) {
        problem =
            e instanceof Error && e.name !== "ZodError"
                ? e.message
                : "Check the schedule and dates.";
    }
    const identical =
        pending &&
        change &&
        JSON.stringify(pending.plan) === JSON.stringify(change.record);
    // An unchanged retry can confirm an earlier committed write even
    // if polling has advanced the plan revision. Never retry across contexts
    // or after the reviewed billing day changes.
    const blocked =
        props.workspace.id !== w.id || props.today !== today || (stale && !identical);
    async function save() {
        if (!change || blocked || busy.current || (!approved && change.removed.length))
            return;
        busy.current = true;
        lock(true);
        try {
            fail("");
            if (pending && !identical) {
                const latest = await readSnapshot();
                if (
                    latest.id !== w.id ||
                    latest.revision !== w.revision ||
                    latest.plans.find((plan) => plan.id === p.id)?.revision !== p.revision
                ) {
                    fail(
                        "An earlier save or another change may have succeeded. Review the latest subscription before changing it.",
                    );
                    return;
                }
                // Both requests use the same original revision. If the old
                // request is still in flight, only one can commit.
            }
            const request: Extract<Command, { type: "putPlan" }> =
                identical && pending
                    ? pending
                    : {
                          schemaVersion: 1,
                          operationId: crypto.randomUUID(),
                          workspaceId: w.id,
                          type: "putPlan",
                          currency: w.currency,
                          expectedRevision: w.revision,
                          plan: change.record,
                      };
            remember(request);
            const saved = await applyCommand(request);
            props.close(saved);
        } catch {
            fail("Could not save. Review the latest subscription and try again.");
        } finally {
            lock(false);
            busy.current = false;
        }
    }
    return (
        <Dialog.Root
            open
            onOpenChange={(v) => {
                if (!v && !busy.current) props.close();
            }}
        >
            <Dialog.Portal>
                <Dialog.Overlay className="ui-shade" />
                <Dialog.Content
                    className="ui-modal ui-confirm break-words"
                    onCloseAutoFocus={(e) => e.preventDefault()}
                >
                    <Dialog.Title>
                        {help ? "How to cancel" : action} · {p.name}
                    </Dialog.Title>
                    <Dialog.Description>
                        This only changes tracking in Subtotal. Your provider controls
                        billing.
                    </Dialog.Description>
                    {help ? (
                        <>
                            <p>
                                Open the provider’s account or billing settings, or the
                                app store where you subscribed. Cancel the subscription
                                there and keep the confirmation and end date.
                            </p>
                            {p.website && (
                                <a
                                    className="underline"
                                    href={p.website}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Open {new URL(p.website).hostname} in a new tab
                                </a>
                            )}
                            {action === "Mark as cancelled" && (
                                <Button onClick={() => guide(false)}>
                                    I’ve cancelled it
                                </Button>
                            )}
                            <Button variant="secondary" onClick={() => props.close()}>
                                Close
                            </Button>
                        </>
                    ) : (
                        <>
                            {!undo && (
                                <label>
                                    {restart
                                        ? "Restart date"
                                        : "First day without billing"}
                                    <input
                                        className="block w-full border-2 rounded-lg p-3"
                                        type="date"
                                        value={date}
                                        disabled={saving}
                                        onChange={(e) => {
                                            choose(e.target.value);
                                            approve(false);
                                            fail("");
                                        }}
                                    />
                                </label>
                            )}
                            {restart && (
                                <label>
                                    New price ({w.currency})
                                    <input
                                        className="block w-full border-2 rounded-lg p-3"
                                        inputMode="decimal"
                                        disabled={saving}
                                        value={amount}
                                        onChange={(e) => {
                                            enter(e.target.value);
                                            fail("");
                                        }}
                                    />
                                </label>
                            )}
                            {change?.description}
                            {!!change?.removed.length && (
                                <>
                                    <strong>
                                        Remove {change.removed.length} past estimated{" "}
                                        {change.removed.length === 1
                                            ? "payment"
                                            : "payments"}
                                    </strong>
                                    <div className="overflow-auto max-h-32 shrink-0">
                                        {change.removed.map((r) => (
                                            <p key={r.date}>{display(r)}</p>
                                        ))}
                                    </div>
                                    <label className="py-3">
                                        <input
                                            type="checkbox"
                                            checked={approved}
                                            disabled={saving}
                                            onChange={(e) => approve(e.target.checked)}
                                        />{" "}
                                        Remove these past estimates
                                    </label>
                                </>
                            )}
                            {(blocked || problem || error) && (
                                <p role="alert">
                                    {error ||
                                        (blocked
                                            ? "This subscription or date changed. Close and reopen to review."
                                            : problem)}
                                </p>
                            )}
                            {!restart && !undo && (
                                <Button
                                    disabled={saving}
                                    variant="text"
                                    onClick={() => guide(true)}
                                >
                                    How to cancel
                                </Button>
                            )}
                            <Button
                                busy={saving}
                                disabled={
                                    !change ||
                                    blocked ||
                                    (!approved && !!change.removed.length)
                                }
                                onClick={save}
                            >
                                {restart
                                    ? "Confirm restart"
                                    : undo
                                      ? "Confirm undo"
                                      : "Confirm cancellation"}
                            </Button>
                            <Button
                                variant="secondary"
                                disabled={saving}
                                onClick={() => props.close()}
                            >
                                {restart || undo ? "Go back" : "Keep it"}
                            </Button>
                        </>
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
