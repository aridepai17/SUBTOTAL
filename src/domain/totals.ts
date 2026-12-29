import { billingDate, type Workspace } from "./schema";
import { occurrences, upcomingCharges, type Occurrence } from "./occurrences";
import { todayIn, type Clock } from "./billing-clock";

export function checkedMinor(value: number) {
    if (!Number.isSafeInteger(value) || value < 0)
        throw new RangeError("Invalid minor-unit total");
    return value;
}
function sum(rows: Occurrence[]) {
    return rows.reduce((sum, row) => checkedMinor(sum + row.amountMinor), 0);
}
function monthStart(date: string, offset = 0) {
    const start = new Date(billingDate.parse(date));
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() + offset);
    return billingDate.parse(start.toISOString().slice(0, 10));
}

// Use a date inside the selected month. Today stays in the remaining bucket.
export function monthTotals(w: Workspace, selected: string, clock?: Clock) {
    return monthTotalsOn(w, selected, todayIn(w.timeZone, clock));
}
export function monthTotalsOn(w: Workspace, selected: string, today: string) {
    billingDate.parse(today);
    const from = monthStart(selected),
        until = monthStart(selected, 1);
    const rows = occurrences(w, { from, until });
    const total = sum(rows);
    const elapsed = sum(rows.filter((row) => row.date < today));
    return {
        from,
        until,
        currency: w.currency,
        rows,
        elapsed,
        remaining: total - elapsed,
        total,
    };
}
export function upcomingTotals(w: Workspace, clock?: Clock) {
    const rows = upcomingCharges(w, clock);
    return { currency: w.currency, rows, count: rows.length, total: sum(rows) };
}
export function landingSummary(w: Workspace, clock?: Clock) {
    const { rows, ...summary } = upcomingTotals(w, clock);
    const more = rows.slice(3);
    return { ...summary, visible: rows.slice(0, 3), more, moreTotal: sum(more) };
}

// Unknown months must not dilute the mean. A partial first month counts once.
export function rangeTotals(w: Workspace, length: 6 | 12, clock?: Clock) {
    return rangeTotalsOn(w, length, todayIn(w.timeZone, clock));
}
export function rangeTotalsOn(w: Workspace, length: 6 | 12, today: string) {
    const from = monthStart(today, 1 - length),
        until = monthStart(today, 1);
    const rows = occurrences(w, { from, until }).filter(
        (row) => row.date >= w.trackingStart,
    );
    const buckets = new Map<string, Occurrence[]>();
    for (const row of rows) {
        const key = row.date.slice(0, 7);
        const bucket = buckets.get(key) ?? [];
        bucket.push(row);
        buckets.set(key, bucket);
    }
    const months = Array.from({ length }, (_, i) => {
        const start = monthStart(from, i);
        const key = start.slice(0, 7);
        const known = monthStart(start, 1) > w.trackingStart;
        const events = buckets.get(key) ?? [];
        return {
            month: key,
            rows: events,
            total: known ? sum(events) : null,
            partial: known && start < w.trackingStart,
        };
    });
    const total = sum(rows);
    const knownMonths = months.filter((m) => m.total !== null).length;
    return {
        currency: w.currency,
        months,
        total,
        knownMonths,
        average: knownMonths ? Math.round(total / knownMonths) : null,
    };
}
