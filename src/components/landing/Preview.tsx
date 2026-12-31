"use client";
import { useState, useRef, useEffect } from "react";
import { CalendarExport } from "../calendar/CalendarExport";
import { MonthBoard } from "../calendar/MonthBoard";
import { calendarMonth, shift, validMonth } from "../calendar/month";
import { forecastOn } from "../../domain/forecasts";
import { priceOn } from "../../domain/occurrences";
import { demo } from "../../fixtures/samples";
import { upcomingAgenda } from "../../domain/agenda";
import { addDays } from "../../domain/recurrence";
import { money } from "../shell/Views";
import type { Workspace } from "../../domain/schema";
import { observePreferences } from "../../data/guest";
import {
    leadText,
    reminderDate,
    displayDate,
    compactDate,
    type Preferences,
} from "../../domain/preferences";
import "./landing.css";
const { today } = demo;
export function Preview({ workspace: custom }: { workspace?: Workspace }) {
    const [prefs, setPrefs] = useState<Preferences>(demo.workspace.preferences);
    useEffect(() => observePreferences(setPrefs), []);
    const workspace = custom ?? { ...demo.workspace, preferences: prefs };
    const [month, setMonth] = useState(today.slice(0, 7));
    const [cursor, setCursor] = useState(today);
    const [selected, select] = useState<string | null>(null);
    const [upcoming, toggle] = useState(false);
    const [direction, slide] = useState(1);
    const pending = useRef("");
    const grid = calendarMonth(workspace, month, today);
    const rolling = upcomingAgenda(workspace, today);
    const { rows, total } = upcoming ? rolling : grid;
    const day = selected ? grid.cells.find((cell) => cell?.date === selected) : null;
    const due = rolling.rows[0]?.date;
    const reminder = due && reminderDate(due, workspace.preferences.alertDays);
    const format = (n: number) => money(n, workspace.currency);
    function move(next: string, date = "") {
        if (!validMonth(next)) return;
        slide(next < month ? -1 : 1);
        setMonth(next);
        toggle(false);
        select(null);
        const focus = date || (today.startsWith(next) ? today : next + "-01");
        setCursor(focus);
        if (date) {
            pending.current = date;
            if (month === next && cursor === date) {
                document.getElementById("date-" + date)?.focus();
                pending.current = "";
            }
        }
    }
    useEffect(() => {
        if (pending.current) {
            document.getElementById("date-" + pending.current)?.focus();
            pending.current = "";
        }
    }, [cursor, month]);
    function step(date: string, n: number) {
        try {
            const next = addDays(date, n);
            move(next.slice(0, 7), next);
        } catch {
            return;
        }
    }
    function choose(date: string) {
        if (!date.startsWith(month)) move(date.slice(0, 7));
        toggle(false);
        select(date === selected ? null : date);
    }
    return (
        <div
            className="preview"
            onKeyDown={(event) => {
                if (event.key === "Escape" && selected && !event.defaultPrevented) {
                    event.preventDefault();
                    select(null);
                }
            }}
        >
            <div className="preview-bar">
                <h2 id="calendar" tabIndex={-1}>
                    The calendar
                </h2>
                <span className="sticker">Sample data</span>
            </div>
            <div className="preview-grid">
                <div className="preview-month">
                    <MonthBoard
                        {...{
                            workspace,
                            grid,
                            month,
                            today,
                            cursor,
                            selected,
                            direction,
                            move,
                            step,
                            setCursor,
                            choose,
                        }}
                        active={cursor}
                    />
                    <div className="day-summary" role="status" aria-atomic="true">
                        {day ? (
                            <>
                                <time dateTime={day.date}>
                                    {compactDate(
                                        day.date,
                                        workspace.preferences.dateFormat,
                                    )}
                                </time>
                                <span>
                                    {day.charges.length
                                        ? day.charges.map((row) => row.name).join(", ")
                                        : "No scheduled charges"}
                                </span>
                                {day.charges.length > 0 && (
                                    <strong>{format(day.total)}</strong>
                                )}
                            </>
                        ) : (
                            "Select a date to see its scheduled charges."
                        )}
                    </div>
                </div>
                <section aria-label="Sample charges" className="ledger">
                    <div className="switcher">
                        {["Month", "Next 30 days"].map((name, i) => (
                            <button
                                key={name}
                                aria-pressed={upcoming === !!i}
                                onClick={() => {
                                    toggle(!!i);
                                    select(null);
                                }}
                            >
                                {name}
                            </button>
                        ))}
                    </div>
                    <div className="bill" aria-live="polite">
                        <span>
                            {upcoming
                                ? "Next 30 days"
                                : grid.until <= today
                                  ? "Elapsed total"
                                  : "Month total"}{" "}
                            · {rows.length} {rows.length === 1 ? "charge" : "charges"}
                        </span>
                        <strong>{format(total)}</strong>
                        {!upcoming && grid.from <= today && today < grid.until && (
                            <div>
                                Elapsed {format(grid.elapsed)} · Remaining{" "}
                                {format(grid.remaining)}
                            </div>
                        )}
                    </div>
                    {rows.map((r) => (
                        <button
                            className="charge"
                            aria-pressed={selected === r.date}
                            key={r.planId + r.date}
                            onClick={() => choose(r.date)}
                        >
                            <time dateTime={r.date}>
                                {compactDate(r.date, workspace.preferences.dateFormat)}
                            </time>
                            <b
                                style={{
                                    background: workspace.plans.find(
                                        (p) => p.id === r.planId,
                                    )?.tile,
                                }}
                            >
                                {r.name[0]}
                            </b>
                            <span>
                                {r.name}
                                {r.trialConversion ? " · Trial ends" : ""}
                            </span>
                            <strong>{format(r.amountMinor)}</strong>
                        </button>
                    ))}
                    {!rows.length && <p>No charges this month.</p>}
                    {!custom && reminder && (
                        <p className="p-4 text-sm" data-reminder="">
                            Sample reminder · {leadText(prefs.alertDays)}.{" "}
                            {displayDate(reminder, prefs.dateFormat)} for the{" "}
                            {displayDate(due, prefs.dateFormat)} renewal.
                        </p>
                    )}
                    {rows.some((r) => r.trialConversion) && (
                        <details>
                            <summary>How do I stop a trial charge?</summary>Cancel with
                            the provider before the conversion date. Subtotal only tracks
                            the schedule.
                        </details>
                    )}
                    <div className="ical-entry">
                        <CalendarExport
                            workspace={workspace}
                            today={today}
                            lead={prefs.alertDays}
                        />
                    </div>
                </section>
            </div>
        </div>
    );
}
const sample = demo.workspace;
const spotify = sample.plans.find((plan) => plan.serviceKey === "spotify")!;
const basePrice = priceOn(spotify, today);
const original = forecastOn(sample, today);
const formatPrice = (value: number) => money(value, sample.currency);

export function PriceStory() {
    const [increase, setIncrease] = useState(0);
    const scenario =
        increase === 0
            ? sample
            : {
                  ...sample,
                  plans: sample.plans.map((plan) =>
                      plan.id !== spotify.id
                          ? plan
                          : {
                                ...plan,
                                prices: [
                                    ...plan.prices,
                                    {
                                        effectiveFrom: today.slice(0, 7) + "-01",
                                        amountMinor: basePrice + increase,
                                    },
                                ],
                            },
                  ),
              };
    const annual = forecastOn(scenario, today).annual;
    return (
        <article className="price-story">
            <div>
                <h3>What does a price hike cost?</h3>
                <p>
                    Try a different Spotify price for December. Earlier months stay the
                    same. Only this example changes.
                </p>
                <div
                    role="group"
                    aria-label="Sample Spotify monthly price"
                    className="price-options"
                >
                    {[0, 200, 500].map((step) => (
                        <button
                            key={step}
                            type="button"
                            aria-pressed={step === increase}
                            onClick={() => setIncrease(step)}
                        >
                            {formatPrice(basePrice + step)}
                        </button>
                    ))}
                </div>
                <div className="price-result" role="status" aria-atomic="true">
                    <span>Estimated yearly total</span>
                    <strong>{formatPrice(annual)}</strong>
                    <span>
                        {increase
                            ? formatPrice(annual - original.annual) + " more per year"
                            : "Original sample price"}
                    </span>
                </div>
            </div>
            <History workspace={scenario} />
        </article>
    );
}

export function History({ workspace = demo.workspace }: { workspace?: Workspace }) {
    const months = Array.from({ length: 6 }, (_, i) =>
        calendarMonth(workspace, shift(today.slice(0, 7), i - 5), today),
    );
    const peak = Math.max(1, ...months.map((m) => m.total));
    return (
        <figure className="history">
            <figcaption>Six months of scheduled charges</figcaption>
            <div className="bars">
                {months.map((m) => (
                    <div key={m.from}>
                        <strong>{money(m.total, workspace.currency)}</strong>
                        <div className="stacked">
                            {workspace.plans.map((p) => {
                                const n = m.rows
                                    .filter((r) => r.planId === p.id)
                                    .reduce((sum, r) => sum + r.amountMinor, 0);
                                return n ? (
                                    <span
                                        key={p.id}
                                        title={
                                            p.name + " " + money(n, workspace.currency)
                                        }
                                        style={{
                                            height: (n / peak) * 100 + "%",
                                            background: p.tile,
                                        }}
                                    />
                                ) : null;
                            })}
                        </div>
                        {new Date(m.from).toLocaleString("en-US", {
                            month: "short",
                            timeZone: "UTC",
                        })}
                    </div>
                ))}
            </div>
            <div className="legend">
                {workspace.plans.map((p) => (
                    <span key={p.id}>
                        <i style={{ background: p.tile }} />
                        {p.name}
                    </span>
                ))}
            </div>
            {workspace.plans
                .flatMap((plan) =>
                    plan.prices.slice(1).map((price, i) => ({
                        plan,
                        price,
                        previous: plan.prices[i].amountMinor,
                    })),
                )
                .sort((a, b) =>
                    a.price.effectiveFrom.localeCompare(b.price.effectiveFrom),
                )
                .map(({ plan, price, previous }) => (
                    <p key={plan.id + price.effectiveFrom}>
                        {price.effectiveFrom} · {plan.name}{" "}
                        {money(previous, workspace.currency)} →{" "}
                        {money(price.amountMinor, workspace.currency)}
                    </p>
                ))}
        </figure>
    );
}
