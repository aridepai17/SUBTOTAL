"use client";
import { displayDate, compactDate } from "../../domain/preferences";

import Link from "next/link";
import { useState } from "react";
import type { Workspace } from "../../domain/schema";
import type { Occurrence } from "../../domain/occurrences";
import { nextCharge, type upcomingAgenda } from "../../domain/agenda";
import { addDays } from "../../domain/recurrence";
import type { calendarMonth } from "./month";
import { money } from "../shell/Views";
import "./agenda.css";

const short = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
});
const long = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const format = (date: string, w: Workspace) =>
    w.context.kind === "demo"
        ? short.format(new Date(date))
        : compactDate(date, w.preferences.dateFormat);
const fullDate = (date: string, w: Workspace) =>
    w.context.kind === "demo"
        ? long.format(new Date(date))
        : displayDate(date, w.preferences.dateFormat);
function detail(row: Occurrence, sample: boolean) {
    return "/app/subscriptions/" + row.planId + (sample ? "?sample=1" : "");
}
function remember(row: Occurrence) {
    history.replaceState(
        { ...history.state, calendarDay: null, agendaRow: row.planId + "-" + row.date },
        "",
    );
}
export function TrialBanner({
    trials,
    today,
    workspace,
}: {
    trials: Occurrence[];
    today: string;
    workspace: Workspace;
}) {
    const sample = workspace.context.kind === "demo";
    const [expanded, setExpanded] = useState(false);
    if (!trials.length) return null;
    return (
        <aside aria-label="Trials ending soon" className="trial-banner">
            {(expanded ? trials : trials.slice(0, 1)).map((row) => {
                const days = (Date.parse(row.date) - Date.parse(today)) / 86400000;
                return (
                    <div key={row.planId}>
                        <span>
                            <strong>
                                {row.name} trial ends in {days}{" "}
                                {days === 1 ? "day" : "days"}
                            </strong>
                            <br />
                            {money(row.amountMinor, row.currency)} {row.cycle} from{" "}
                            {fullDate(row.date, workspace)}
                        </span>
                        <Link
                            href={detail(row, sample)}
                            aria-label={"Review " + row.name}
                        >
                            Review →
                        </Link>
                    </div>
                );
            })}
            {trials.length > 1 && (
                <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                    {expanded ? "Show fewer" : "Show all " + trials.length + " trials"}
                </button>
            )}
        </aside>
    );
}

type Props = {
    workspace: Workspace;
    today: string;
    grid: ReturnType<typeof calendarMonth>;
    rolling: ReturnType<typeof upcomingAgenda>;
    upcoming: boolean;
    toggle: (value: boolean) => void;
    jump: (date: string) => void;
    selected: string | null;
    add: () => void;
};
export function AgendaSummary({
    workspace: w,
    today,
    grid,
    rolling,
    upcoming,
    toggle,
    add,
}: Omit<Props, "jump" | "selected">) {
    const { rows, total } = upcoming ? rolling : grid;
    const amount = (n: number) => money(n, w.currency);
    if (!w.plans.length)
        return (
            <aside className="agenda-empty shell-panel">
                <h2>Your calendar is clear</h2>
                <p>
                    Pick a date on the calendar or add a plan below. You can also import a
                    Subtotal backup.
                </p>
                <button onClick={add}>Add your first subscription →</button>
                <Link className="underline" href="/app/settings#import">
                    Import backup
                </Link>
            </aside>
        );
    return (
        <section aria-label="Renewal summary" className="agenda-top">
            <div role="group" aria-label="Billing period" className="agenda-switch">
                <button aria-pressed={!upcoming} onClick={() => toggle(false)}>
                    Month
                </button>
                <button aria-pressed={upcoming} onClick={() => toggle(true)}>
                    Next 30 days
                </button>
            </div>
            <div aria-live="polite" className="agenda-summary">
                <div className="agenda-meta">
                    <span>
                        {upcoming
                            ? format(today, w) +
                              " – " +
                              format(addDays(rolling.until, -1), w)
                            : "Month total"}
                    </span>
                    <span>
                        {rows.length} {rows.length === 1 ? "charge" : "charges"}
                    </span>
                </div>
                <strong>{amount(total)}</strong>
                {!upcoming && rows.length > 0 && (
                    <div className="agenda-split">
                        {grid.from <= today && (
                            <p>
                                Paid so far<b>{amount(grid.elapsed)}</b>
                            </p>
                        )}
                        {grid.until > today && (
                            <p>
                                Still to come<b>{amount(grid.remaining)}</b>
                            </p>
                        )}
                    </div>
                )}
                {!upcoming && rows.length > 0 && grid.from <= today && (
                    <p className="mt-3 text-sm text-muted">
                        “Paid so far” is estimated from your schedule. Subtotal hasn’t
                        verified these payments.
                    </p>
                )}
            </div>
        </section>
    );
}
export function Agenda({
    workspace: w,
    today,
    grid,
    rolling,
    upcoming,
    jump,
    selected,
}: Omit<Props, "toggle" | "add">) {
    if (!w.plans.length) return null;
    const sample = w.context.kind === "demo";
    const { rows } = upcoming ? rolling : grid;
    const next = rows.length
        ? undefined
        : nextCharge(w, upcoming ? rolling.until : grid.until);
    const amount = (n: number) => money(n, w.currency);
    const tiles = new Map(w.plans.map((p) => [p.id, p.tile]));
    return (
        <section className="agenda-list" aria-label="Charges">
            {rolling.paused && (
                <Link
                    className="agenda-note underline"
                    href="/app/subscriptions?status=paused"
                >
                    All plans paused · View paused plans
                </Link>
            )}
            {!rows.length && (
                <div className="agenda-note">
                    <h3>
                        {upcoming
                            ? "No charges in the next 30 days"
                            : "No charges this month"}
                    </h3>
                    {next ? (
                        <button onClick={() => jump(next)}>
                            Next charge · {fullDate(next, w)} →
                        </button>
                    ) : (
                        <p>No later charges scheduled.</p>
                    )}
                </div>
            )}
            {rows.map((row) => {
                const id = row.planId + "-" + row.date;
                return (
                    <div
                        key={id}
                        className="agenda-row"
                        data-selected={row.date === selected}
                    >
                        <button
                            className="agenda-date"
                            aria-label={
                                "Show " + row.name + " on " + fullDate(row.date, w)
                            }
                            onClick={() => jump(row.date)}
                        >
                            {row.date === today ? "Today" : format(row.date, w)}
                        </button>
                        <Link
                            href={detail(row, sample)}
                            id={"agenda-" + id}
                            onNavigate={() => remember(row)}
                        >
                            <span
                                className="agenda-icon"
                                style={{ background: tiles.get(row.planId) }}
                                aria-hidden="true"
                            >
                                {Array.from(row.name)[0].toUpperCase()}
                            </span>
                            <span>
                                {row.name}
                                {row.trialConversion && <small>Trial conversion</small>}
                            </span>
                            <strong>{amount(row.amountMinor)}</strong>
                        </Link>
                    </div>
                );
            })}
            {rows.some((row) => row.trialConversion) && (
                <details className="agenda-note">
                    <summary>How do I stop a trial charge?</summary>Cancel with the
                    service before the trial ends. Changes in Subtotal only update your
                    tracker.
                </details>
            )}
        </section>
    );
}
