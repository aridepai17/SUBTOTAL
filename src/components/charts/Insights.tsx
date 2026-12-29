"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { money, Blank } from "../shell/Views";
import { Button } from "../ui/controls";
import { displayDate } from "../../domain/preferences";
import { selectedSavings } from "../../domain/forecasts";
import { insights } from "../../domain/insights";
import type { Workspace } from "../../domain/schema";
import "./insights.css";

const monthLabel = (key: string, short = false) =>
    new Date(key + "-01").toLocaleDateString("en-US", {
        month: short ? "short" : "long",
        year: short ? undefined : "numeric",
        timeZone: "UTC",
    });
type Data = ReturnType<typeof insights>;

function MonthlyBars({
    data,
    selected,
    select,
}: {
    data: Data;
    selected: string;
    select: (key: string) => void;
}) {
    const { months, services, currency } = data;
    const max = Math.max(1, ...months.map((m) => m.total ?? 0));
    const rail = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const el = rail.current;
        const target = el?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
        if (el && target)
            el.scrollLeft = target.offsetLeft - (el.clientWidth - target.offsetWidth) / 2;
    }, [selected, months.length]);
    return (
        <>
            <div className="in-rail" ref={rail} role="group" aria-label="Select a month">
                {months.map((m, i) => {
                    const amount = m.total === null ? "—" : money(m.total, currency);
                    return (
                        <button
                            type="button"
                            key={m.month}
                            aria-pressed={m.month === selected}
                            aria-label={
                                monthLabel(m.month) +
                                ", " +
                                (m.total === null ? "Unknown" : amount)
                            }
                            onClick={() => select(m.month)}
                            onKeyDown={(e) => {
                                const next =
                                    e.key === "ArrowLeft"
                                        ? i - 1
                                        : e.key === "ArrowRight"
                                          ? i + 1
                                          : e.key === "Home"
                                            ? 0
                                            : e.key === "End"
                                              ? months.length - 1
                                              : null;
                                if (next === null || !months[next]) return;
                                e.preventDefault();
                                rail.current?.querySelectorAll("button")[next].focus();
                                select(months[next].month);
                            }}
                        >
                            <span className="in-stack">
                                <b>{amount}</b>
                                {services.map((p) => {
                                    const value = m.byPlan.get(p.id);
                                    return value ? (
                                        <i
                                            aria-hidden="true"
                                            key={p.id}
                                            style={{
                                                backgroundColor: p.tile,
                                                height: (value / max) * 145,
                                            }}
                                        />
                                    ) : null;
                                })}
                            </span>
                            <strong>{monthLabel(m.month, true)}</strong>
                        </button>
                    );
                })}
            </div>
            <ul className="in-key">
                {services.map((p) => (
                    <li key={p.id}>
                        <i style={{ backgroundColor: p.tile }} />
                        {p.name}
                    </li>
                ))}
            </ul>
            <details>
                <summary>View data table</summary>
                <table>
                    <caption>Monthly charges by service</caption>
                    <thead>
                        <tr>
                            <th scope="col">Month</th>
                            <th scope="col">Service</th>
                            <th scope="col">Amount</th>
                        </tr>
                    </thead>
                    {months.map((m) => (
                        <tbody key={m.month}>
                            {services
                                .filter((p) => m.byPlan.has(p.id))
                                .map((p) => (
                                    <tr key={p.id}>
                                        <td>{monthLabel(m.month)}</td>
                                        <th scope="row">{p.name}</th>
                                        <td>{money(m.byPlan.get(p.id)!, currency)}</td>
                                    </tr>
                                ))}
                            <tr>
                                <th scope="row">{monthLabel(m.month)}</th>
                                <td>Total</td>
                                <td>
                                    {m.total === null
                                        ? "Unknown"
                                        : money(m.total, currency)}
                                </td>
                            </tr>
                        </tbody>
                    ))}
                </table>
            </details>
        </>
    );
}

export function InsightsPanel({
    workspace: w,
    today,
}: {
    workspace: Workspace;
    today: string;
}) {
    const [length, setLength] = useState<6 | 12>(6);
    const [choice, select] = useState("");
    const [ids, setIds] = useState<string[]>([]);
    const data = useMemo(() => insights(w, today, length), [w, today, length]);
    const { months, rates, knownMonths, history } = data;
    const picked = months.find((m) => m.month === choice) ?? months[months.length - 1];
    const format = (n: number | null) => (n === null ? "—" : money(n, w.currency));
    const date = (d: string) => displayDate(d, w.preferences.dateFormat);
    const preview = selectedSavings(rates, ids);
    const scheduled = months
        .at(-1)!
        .rows.reduce((s, r) => s + (r.date >= today ? r.amountMinor : 0), 0);
    const demo = w.context.kind === "demo";
    const empty = !w.plans.length;
    const add = (
        <Button
            onClick={() =>
                document.querySelector<HTMLButtonElement>(".shell-add")?.click()
            }
        >
            Add subscription
        </Button>
    );
    if (empty)
        return (
            <div className="in-empty">
                <Blank
                    title="No spending history yet"
                    copy="Add a subscription to start tracking costs. Your trend appears once two months have charges."
                />
                <div>
                    {add}
                    <Link href="/demo" className="font-bold underline">
                        Explore the demo
                    </Link>
                </div>
            </div>
        );
    return (
        <div className="insights">
            <div className="in-heading">
                <strong>
                    {monthLabel(months[0].month)} – {monthLabel(months.at(-1)!.month)}
                </strong>
                <div className="in-switch" role="group" aria-label="History range">
                    {([6, 12] as const).map((n) => (
                        <button
                            key={n}
                            aria-pressed={length === n}
                            onClick={() => {
                                if (
                                    n < length &&
                                    !months.slice(-n).some((m) => m.month === choice)
                                )
                                    select("");
                                setLength(n);
                            }}
                        >
                            {n} months
                        </button>
                    ))}
                </div>
            </div>
            <dl className="in-metrics">
                <div>
                    <dt>Range total</dt>
                    <dd>{format(knownMonths ? data.total : null)}</dd>
                </div>
                <div>
                    <dt>Monthly average</dt>
                    <dd>{format(data.average)}</dd>
                </div>
                <div>
                    <dt>Projected annual rate</dt>
                    <dd>{format(rates.annual)}</dd>
                </div>
            </dl>
            <div className="in-grid">
                <section className="in-panel">
                    <h2>Monthly charges</h2>
                    <p>
                        Based on billing schedules. {format(scheduled)} scheduled from
                        today through month-end.
                    </p>
                    {(knownMonths < length || months.some((m) => m.partial)) && (
                        <p>
                            Tracking from {date(w.trackingStart)}. Average based on{" "}
                            {knownMonths} known {knownMonths === 1 ? "month" : "months"}.
                            A dash means unknown. Partial months count once.
                        </p>
                    )}
                    {!data.hasTrend && (
                        <div className="in-low">
                            <h3>More history needed</h3>
                            <p>
                                A trend needs charges in at least two months of this
                                range.
                            </p>
                            {!demo && add}
                        </div>
                    )}
                    <MonthlyBars data={data} selected={picked.month} select={select} />
                </section>
                <section
                    className={"in-panel in-detail" + (demo ? " history" : "")}
                    aria-live="polite"
                >
                    <div className="in-heading">
                        <h2>{monthLabel(picked.month)}</h2>
                        <strong>{format(picked.total)}</strong>
                    </div>
                    {picked.partial && <p>Partial month from {date(w.trackingStart)}</p>}
                    {!picked.rows.length && (
                        <p>
                            {picked.total === null
                                ? "Before tracking began."
                                : "No charges this month."}
                        </p>
                    )}
                    <ul key={picked.month}>
                        {picked.rows.map((r) => (
                            <li key={r.planId + r.date}>
                                <span>
                                    {r.name}
                                    <small>
                                        {date(r.date)}
                                        {r.date >= today ? " · Scheduled" : ""}
                                    </small>
                                </span>
                                <b>{format(r.amountMinor)}</b>
                            </li>
                        ))}
                    </ul>
                </section>
            </div>
            <div className="in-grid in-bottom">
                <section className="in-panel">
                    <div className="in-heading">
                        <h2>By category</h2>
                        <strong>{format(rates.monthly)}/mo</strong>
                    </div>
                    <p>
                        Current monthly equivalents. Yearly plans are spread across 12
                        months.
                    </p>
                    {rates.categories.map((c) => (
                        <div className="in-category" key={c.category}>
                            <div className="in-heading">
                                <b>{c.category}</b>
                                <b>{format(c.monthly)}</b>
                            </div>
                            <div>
                                <i
                                    style={{
                                        width:
                                            (100 * c.annual) /
                                                rates.categories[0].annual +
                                            "%",
                                    }}
                                />
                            </div>
                        </div>
                    ))}
                    {!rates.plans.length && <p>No active paid subscriptions.</p>}
                </section>
                <section className="in-panel in-what">
                    <div className="in-heading">
                        <h2>What if?</h2>
                        <button disabled={!ids.length} onClick={() => setIds([])}>
                            Reset
                        </button>
                    </div>
                    <p>
                        Select active plans to estimate savings at current rates. No
                        subscriptions will change.
                    </p>
                    <output aria-live="polite">
                        <strong>{format(preview.annual)}</strong> per year ·{" "}
                        {format(preview.monthly)} per month
                    </output>
                    {rates.plans.map((p) => (
                        <label key={p.id}>
                            <input
                                type="checkbox"
                                checked={ids.includes(p.id)}
                                onChange={(e) =>
                                    setIds(
                                        e.target.checked
                                            ? [...ids, p.id]
                                            : ids.filter((id) => id !== p.id),
                                    )
                                }
                            />
                            <span>{p.name}</span>
                            <b>{format(p.annual)}/yr</b>
                        </label>
                    ))}
                    {!rates.plans.length && <p>No active paid plans to select.</p>}
                </section>
            </div>
            <section className="in-panel in-changes">
                <h2>What changed</h2>
                {!history.length && <p>No changes in this range through today.</p>}
                <ul>
                    {history.map((e) => (
                        <li key={e.id + e.date + e.action}>
                            <time dateTime={e.date}>{date(e.date)}</time>
                            <b>{e.name}</b>
                            <span>
                                {e.action}
                                {e.before !== undefined && e.after !== undefined
                                    ? " · " + format(e.before) + " → " + format(e.after)
                                    : ""}
                                {e.beforeCycle && e.afterCycle
                                    ? " · " + e.beforeCycle + " → " + e.afterCycle
                                    : ""}
                            </span>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
