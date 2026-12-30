import { useMemo, useRef, useState } from "react";
import { Button, TextLink } from "../../../components/ui/controls";
import { Confirm } from "../../../components/ui/overlays";
import { money } from "../../../components/shell/Views";
import { applyCommand } from "../../../data/guest";
import { RevisionConflict } from "../../../data/mutations";
import { downloadBackup } from "../../../data/local-export";
import {
    listCommand,
    preview,
    readBackup,
    restore,
    type Backup,
} from "../../../lib/backup";
import { todayIn } from "../../../domain/billing-clock";
import type { Workspace } from "../../../domain/schema";

type Choice = "keep" | "use";
type Review = {
    file: Backup;
    name: string;
    revision: number;
    choices: Record<string, Choice>;
};
type Action = "merge" | "replace" | "clear" | "undo";
function Version({
    plan,
    currency,
}: {
    plan: Backup["plans"][number];
    currency: Workspace["currency"];
}) {
    return (
        <div>
            <strong>{plan.name}</strong>
            <p>
                {plan.category}
                {plan.paymentNickname && " · " + plan.paymentNickname}
            </p>
            {plan.prices.map((p) => (
                <p key={p.effectiveFrom}>
                    {p.effectiveFrom} · {money(p.amountMinor, currency)}
                </p>
            ))}
            <details>
                <summary>Full history and notes</summary>
                <p>
                    Added {plan.createdAt.slice(0, 10)} · {plan.serviceKey}
                </p>
                {plan.schedules.map((s) => (
                    <p key={s.startsOn}>
                        {s.cycle} from {s.startsOn}
                        {s.endsBefore && " until " + s.endsBefore} · First charge{" "}
                        {s.anchor}
                        {s.trialStartsOn && " · Trial from " + s.trialStartsOn}
                    </p>
                ))}
                {plan.lifecycle.map((l) => (
                    <p key={l.startsOn}>
                        {l.kind} from {l.startsOn}
                        {l.endsBefore && " until " + l.endsBefore}
                    </p>
                ))}
                {plan.website && <p>{plan.website}</p>}
                {plan.notes && <p className="whitespace-pre-wrap">{plan.notes}</p>}
                <details>
                    <summary>Compare raw fields</summary>
                    <pre>{JSON.stringify(plan, null, 2)}</pre>
                </details>
            </details>
        </div>
    );
}
function Conflict({
    current,
    incoming,
    currency,
    disabled,
    value,
    choose,
}: {
    current: Backup["plans"][number];
    incoming: Backup["plans"][number];
    currency: Workspace["currency"];
    disabled: boolean;
    value?: Choice;
    choose: (value: Choice) => void;
}) {
    return (
        <fieldset disabled={disabled}>
            <legend>Resolve {current.name}</legend>
            <div className="versions">
                {(["keep", "use"] as const).map((choice) => (
                    <div key={choice}>
                        <label>
                            <input
                                type="radio"
                                name={current.originId}
                                checked={value === choice}
                                onChange={() => choose(choice)}
                            />
                            {choice === "keep" ? "Keep current" : "Use backup"}
                        </label>
                        <Version
                            plan={choice === "keep" ? current : incoming}
                            currency={currency}
                        />
                    </div>
                ))}
            </div>
        </fieldset>
    );
}

export function Recovery({
    w,
    waiting,
    commit,
}: {
    w: Workspace;
    waiting: boolean;
    commit: (value: Workspace) => void;
}) {
    const [review, setReview] = useState<Review>();
    const [undo, setUndo] = useState<{ before: Workspace; revision: number }>();
    const [confirm, ask] = useState<{ action: "clear" | "replace"; revision: number }>();
    const [message, say] = useState("");
    const [error, fail] = useState("");
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const status = useRef<HTMLDivElement>(null);
    const file = review?.file;
    const counts = useMemo(() => (file ? preview(w, file) : undefined), [w, file]);
    const changed = review && review.revision !== w.revision;
    const disabled = busy || waiting;
    const count = w.plans.length;
    const label = count + " subscription" + (count === 1 ? "" : "s");
    function focus() {
        requestAnimationFrame(() => status.current?.focus());
    }
    async function load(input: FileList | null) {
        if (!input?.length || disabled || lock.current) return;
        const item = input[0];
        const multiple = input.length !== 1;
        lock.current = true;
        setBusy(true);
        setReview(undefined);
        fail("");
        say("Reading backup…");
        try {
            if (multiple) throw Error("Choose one backup at a time.");
            if (item.size > 8388608) throw Error("Choose a backup of 8 MiB or less.");
            const data = readBackup(await item.text(), w);
            setReview({ file: data, name: item.name, revision: w.revision, choices: {} });
            say("Review this backup before applying changes.");
        } catch (e) {
            say("");
            fail(e instanceof Error ? e.message : "Could not read this file.");
        } finally {
            lock.current = false;
            setBusy(false);
            focus();
        }
    }
    function exportFirst() {
        try {
            say(
                downloadBackup(w)
                    ? "Download requested."
                    : "Download requested. Could not record the time.",
            );
            fail("");
        } catch {
            fail("Could not export. Try again before continuing.");
        }
        focus();
    }
    async function apply(action: Action) {
        if (disabled || lock.current) return;
        ask(undefined);
        fail("");
        say("");
        lock.current = true;
        setBusy(true);
        try {
            let command;
            if (action === "clear")
                command = listCommand(w, {
                    ...w,
                    plans: [],
                    trackingStart: todayIn(w.timeZone),
                });
            else if (action === "undo") {
                if (!undo || undo.revision !== w.revision) return;
                command = listCommand(w, undo.before);
            } else {
                if (!review || changed) return;
                command = restore(w, review.file, action, review.choices);
            }
            if (!command) {
                say("No changes needed.");
                return;
            }
            const next = await applyCommand(command);
            commit(next);
            setUndo(
                action === "clear" ? { before: w, revision: next.revision } : undefined,
            );
            setReview(undefined);
            say(
                action === "clear"
                    ? "Guest list cleared."
                    : action === "undo"
                      ? "Guest list restored."
                      : "Backup imported.",
            );
        } catch (e) {
            if (e instanceof RevisionConflict) {
                commit(e.current);
                fail("Guest list changed. Review the latest list and try again.");
            } else fail("Could not save. Your list is unchanged. Try again.");
        } finally {
            lock.current = false;
            setBusy(false);
            focus();
        }
    }
    const replacing = confirm?.action === "replace";
    return (
        <>
            <section className="shell-panel recovery" id="import">
                <h2>Import backup</h2>
                <p>
                    Destination · Guest workspace on this browser · {label} · {w.currency}
                </p>
                <label
                    className="backup-drop"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                        e.preventDefault();
                        void load(e.dataTransfer.files);
                    }}
                >
                    Choose or drop a JSON backup
                    <input
                        type="file"
                        disabled={disabled}
                        accept=".json,application/json"
                        onChange={(e) => {
                            void load(e.currentTarget.files);
                            e.currentTarget.value = "";
                        }}
                    />
                </label>
                <div tabIndex={-1} ref={status}>
                    {error && <p role="alert">{error}</p>}
                    <p role="status">{message}</p>
                    {message === "Backup imported." && (
                        <TextLink href="/app">View calendar</TextLink>
                    )}
                </div>
                {review && file && counts && (
                    <>
                        <h3>
                            {review.name} · {file.currency} · {file.timeZone}
                        </h3>
                        <p>
                            {counts.fresh.length} new · {counts.identical} identical ·{" "}
                            {counts.conflicts.length} conflicting · 0 invalid
                        </p>
                        <p>
                            Exported {file.exportedAt.slice(0, 10)} · Tracking since{" "}
                            {file.trackingStart} · {file.preferences.weekStartsOn} start ·{" "}
                            {file.preferences.dateFormat} dates · Reminder lead{" "}
                            {file.preferences.alertDays} days
                        </p>
                        <details>
                            <summary>Review all {file.plans.length} records</summary>
                            {file.plans.map((p) => (
                                <Version
                                    key={p.originId}
                                    plan={p}
                                    currency={file.currency}
                                />
                            ))}
                        </details>
                        {changed ? (
                            <>
                                <p role="alert">
                                    Guest list changed. Counts have refreshed. Review your
                                    choices again.
                                </p>
                                <Button
                                    onClick={() =>
                                        setReview({
                                            ...review,
                                            revision: w.revision,
                                            choices: {},
                                        })
                                    }
                                >
                                    Review latest list
                                </Button>
                            </>
                        ) : (
                            <>
                                {w.currency !== file.currency ? (
                                    <p>
                                        Merge requires {w.currency}. Replace the list to
                                        switch to {file.currency}.
                                    </p>
                                ) : (
                                    <>
                                        <p>
                                            Merge adds new records and skips identical
                                            ones. Your settings stay the same.
                                        </p>
                                        {counts.conflicts.map(({ current, incoming }) => (
                                            <Conflict
                                                key={current.originId}
                                                current={current}
                                                incoming={incoming}
                                                currency={w.currency}
                                                disabled={disabled}
                                                value={review.choices[current.originId]}
                                                choose={(choice) =>
                                                    setReview({
                                                        ...review,
                                                        choices: {
                                                            ...review.choices,
                                                            [current.originId]: choice,
                                                        },
                                                    })
                                                }
                                            />
                                        ))}
                                        <Button
                                            disabled={
                                                disabled ||
                                                counts.conflicts.some(
                                                    (c) =>
                                                        !review.choices[
                                                            c.current.originId
                                                        ],
                                                ) ||
                                                (!counts.fresh.length &&
                                                    !Object.values(
                                                        review.choices,
                                                    ).includes("use"))
                                            }
                                            onClick={() => apply("merge")}
                                        >
                                            Merge backup
                                        </Button>
                                    </>
                                )}
                                <p>
                                    Replace removes the current list and its history. It
                                    adopts the file’s currency, time zone, tracking start
                                    and preferences.
                                </p>
                                <div className="backup-actions">
                                    <Button
                                        disabled={disabled}
                                        variant="secondary"
                                        onClick={exportFirst}
                                    >
                                        Export current list
                                    </Button>
                                    <Button
                                        disabled={disabled}
                                        variant="danger"
                                        onClick={() =>
                                            ask({
                                                action: "replace",
                                                revision: w.revision,
                                            })
                                        }
                                    >
                                        Replace list
                                    </Button>
                                </div>
                            </>
                        )}
                        <Button
                            variant="text"
                            disabled={disabled}
                            onClick={() => {
                                setReview(undefined);
                                say("Import cancelled.");
                                fail("");
                                focus();
                            }}
                        >
                            Cancel import
                        </Button>
                    </>
                )}
            </section>
            <section className="shell-panel recovery danger-zone">
                <h2>Clear guest list</h2>
                <p>
                    This removes {label} and all billing history from this browser. Your
                    settings stay. Provider subscriptions continue.
                </p>
                {count > 0 && (
                    <div className="backup-actions">
                        <Button
                            disabled={disabled}
                            variant="secondary"
                            onClick={exportFirst}
                        >
                            Export before clearing
                        </Button>
                        <Button
                            disabled={disabled}
                            variant="danger"
                            onClick={() => ask({ action: "clear", revision: w.revision })}
                        >
                            Clear list
                        </Button>
                    </div>
                )}
                {undo && undo.revision === w.revision && (
                    <>
                        <p>
                            Undo is available until you leave Settings or change the
                            workspace.
                        </p>
                        <Button disabled={disabled} onClick={() => apply("undo")}>
                            Undo clear
                        </Button>
                    </>
                )}
            </section>
            <Confirm
                open={!!confirm && confirm.revision === w.revision}
                onCancel={() => ask(undefined)}
                cancelLabel="Keep current list"
                fallbackFocus={() => status.current}
                title={replacing ? "Replace guest list?" : "Clear guest list?"}
                description={
                    replacing
                        ? "Remove " +
                          label +
                          " and their history, then restore " +
                          file?.plans.length +
                          " records and settings from " +
                          review?.name +
                          " (" +
                          file?.currency +
                          ")?"
                        : "Remove " +
                          label +
                          " and their history from this guest workspace? Preferences will stay."
                }
                action={replacing ? "Confirm replacement" : "Confirm clear"}
                onConfirm={() => {
                    if (confirm?.revision === w.revision) void apply(confirm.action);
                }}
            />
        </>
    );
}
