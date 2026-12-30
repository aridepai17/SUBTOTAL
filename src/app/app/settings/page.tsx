"use client";
import { EmailReminders } from "./EmailReminders";
import { AccountExit } from "./AccountExit";
import { AccountLink } from "../../../components/Account";
import { useRef, useState, useSyncExternalStore } from "react";
import { CalendarExport } from "../../../components/calendar/CalendarExport";
import { Screen } from "../../../components/shell/Shell";
import { useWorkspace } from "../../../components/shell/Workspace";
import { Button, TextLink } from "../../../components/ui/controls";
import ThemePicker from "../../../components/theme/ThemePicker";
import { useRepository } from "../../../components/shell/Workspace";
import { downloadBackup, lastExport, watchExport } from "../../../data/local-export";
import {
    currency,
    preferences,
    type Currency,
    type Workspace,
} from "../../../domain/schema";
import { displayDate, leadText, reminderDate } from "../../../domain/preferences";
import { nextCharge } from "../../../domain/agenda";
import { Recovery } from "./Recovery";
import "./settings.css";

type Selection = Pick<Workspace, "currency" | "preferences">;
export default function Settings() {
    const { applyCommand, review } = useRepository();
    const { workspace: observed, today } = useWorkspace();
    const [saved, commit] = useState<Workspace>();
    const workspace =
        observed.context.kind === "guest" &&
        saved?.id === observed.id &&
        saved.revision > observed.revision
            ? saved
            : observed;
    const [pending, set] = useState<Selection>();
    const [notice, say] = useState("");
    const [download, report] = useState("");
    const locked = useRef(false);
    const exported = useSyncExternalStore(
        watchExport,
        () => lastExport(workspace.id),
        () => null,
    );
    const count = workspace.plans.length;
    const current = pending ?? workspace;
    const { dateFormat, weekStartsOn, alertDays } = current.preferences;
    const next = nextCharge(workspace, today);
    const reminder = next && reminderDate(next, alertDays);
    async function save(
        change: { currency: Currency } | { preferences: Workspace["preferences"] },
    ) {
        if (locked.current) return;
        locked.current = true;
        set({ ...workspace, ...change });
        say("Saving…");
        try {
            const envelope = {
                schemaVersion: 1 as const,
                operationId: crypto.randomUUID(),
                workspaceId: workspace.id,
                expectedRevision: workspace.revision,
            };
            const result = await applyCommand(
                "currency" in change
                    ? { ...envelope, type: "setCurrency", ...change }
                    : { ...envelope, type: "setPreferences", ...change },
            );
            // Only the guest repository needs to bridge its asynchronous subscription.
            // Member projections can move backwards when a pending edit is discarded.
            if (result.context.kind === "guest") commit(result);
            say(
                result.context.kind === "account"
                    ? "Settings updated."
                    : "Saved in this browser.",
            );
        } catch {
            say("Could not save. Review the current settings and try again.");
        } finally {
            locked.current = false;
            set(undefined);
        }
    }
    function update(patch: Partial<Workspace["preferences"]>) {
        void save({ preferences: { ...workspace.preferences, ...patch } });
    }
    return (
        <div className="settings mx-auto max-w-[720px]">
            <Screen title="Settings">
                <section className="shell-panel">
                    {review ? (
                        <>
                            <h2>Account workspace</h2>
                            <Button variant="secondary" onClick={review}>
                                Review browser list
                            </Button>
                        </>
                    ) : (
                        <>
                            <h2>Guest workspace</h2>
                            <p>
                                Your list is stored in this browser. Clearing site data
                                removes it.
                            </p>
                        </>
                    )}
                    {!review && <AccountLink className="font-bold underline" />}
                </section>
                <section className="shell-panel">
                    <h2>Billing preferences</h2>
                    <dl>
                        <dt>Time zone</dt>
                        <dd>{workspace.timeZone}</dd>
                    </dl>
                    <label>
                        Currency
                        <select
                            disabled={!!pending || count > 0}
                            value={current.currency}
                            onChange={(e) =>
                                save({ currency: currency.parse(e.target.value) })
                            }
                        >
                            {currency.options.map((c) => (
                                <option key={c}>{c}</option>
                            ))}
                        </select>
                    </label>
                    {count > 0 && (
                        <p>
                            Currency is locked while your list contains subscriptions.
                            Changing it would reinterpret existing prices.
                        </p>
                    )}
                    <label>
                        Date format
                        <select
                            disabled={!!pending}
                            value={dateFormat}
                            onChange={(e) =>
                                update({
                                    dateFormat: preferences.shape.dateFormat.parse(
                                        e.target.value,
                                    ),
                                })
                            }
                        >
                            {preferences.shape.dateFormat.options.map((f) => (
                                <option key={f} value={f}>
                                    {f === "iso"
                                        ? "ISO"
                                        : f === "day-first"
                                          ? "Day first"
                                          : "Month first"}{" "}
                                    · {displayDate("2026-12-27", f)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <fieldset disabled={!!pending}>
                        <legend>Week starts on</legend>
                        <div className="setting-switch">
                            {preferences.shape.weekStartsOn.options.map((day) => (
                                <button
                                    key={day}
                                    aria-pressed={weekStartsOn === day}
                                    onClick={() => update({ weekStartsOn: day })}
                                >
                                    {day}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    <div className="flex items-center justify-between gap-2">
                        Appearance
                        <ThemePicker showLabel />
                    </div>
                </section>
                <section className="shell-panel">
                    <h2>Calendar reminders</h2>
                    <label>
                        Reminder lead
                        <select
                            value={alertDays}
                            disabled={!!pending}
                            onChange={(e) =>
                                update({ alertDays: Number(e.target.value) })
                            }
                        >
                            {Array.from(new Set([0, 1, 2, 3, 5, 7, 14, alertDays]))
                                .sort((a, b) => a - b)
                                .map((n) => (
                                    <option key={n} value={n}>
                                        {leadText(n)}
                                    </option>
                                ))}
                        </select>
                    </label>
                    {next && reminder ? (
                        <p>
                            Reminder on {displayDate(reminder, dateFormat)} for renewal on{" "}
                            {displayDate(next, dateFormat)}.{" "}
                            {reminder < today &&
                                "This reminder is already in the past and may not fire."}
                        </p>
                    ) : (
                        <p>No reminder date to preview.</p>
                    )}
                    <p>
                        Export again after schedule changes. Your calendar app controls
                        alerts. Subtotal sends no email or push alerts.
                    </p>
                    <CalendarExport
                        workspace={workspace}
                        today={today}
                        disabled={!!pending}
                    />
                </section>
                <p role="status">{notice}</p>
                {workspace.context.kind === "account" && (
                    <EmailReminders
                        key={workspace.context.ownerId}
                        owner={workspace.context.ownerId}
                        zone={workspace.timeZone}
                    />
                )}
                {review && <AccountExit key={workspace.id} />}
                {!review && (
                    <>
                        <section className="shell-panel" id="export">
                            <h2>Personal guest backup</h2>
                            <strong>
                                {count} subscription{count === 1 ? "" : "s"}
                            </strong>
                            <p>
                                Includes paused and cancelled subscriptions. Anyone with
                                the JSON file can read it, including your notes.
                            </p>
                            <p>
                                Last export started on this device ·{" "}
                                {exported ? (
                                    <time dateTime={exported}>
                                        {new Date(exported).toLocaleString()}
                                    </time>
                                ) : (
                                    "No export recorded"
                                )}
                            </p>
                            <Button
                                disabled={!!pending}
                                onClick={() => {
                                    try {
                                        report(
                                            downloadBackup(workspace)
                                                ? "Download requested."
                                                : "Download requested. Could not record the export time.",
                                        );
                                    } catch {
                                        report(
                                            "Could not start the download. Try again.",
                                        );
                                    }
                                }}
                            >
                                Export JSON
                            </Button>
                            {download && <p role="status">{download}</p>}
                            <TextLink href="/demo">Explore sample data</TextLink>
                        </section>
                        <Recovery
                            key={workspace.id}
                            w={workspace}
                            waiting={!!pending}
                            commit={commit}
                        />
                    </>
                )}
            </Screen>
        </div>
    );
}
