import {
    billingDate,
    workspace,
    type Plan,
    type Workspace,
    type Currency,
    type Cycle,
} from "./schema";
import { billingDates, checkWindow, type DateWindow } from "./recurrence";
import { upcomingWindow, type Clock } from "./billing-clock";

export type Occurrence = {
    planId: string;
    name: string;
    category: string;
    date: string;
    amountMinor: number;
    currency: Currency;
    cycle: Cycle;
    trialConversion: boolean;
};

// Validated histories are sorted with unique effective dates.
function latest<T>(
    rows: readonly T[],
    date: string,
    start: (row: T) => string,
): T | undefined {
    let left = 0,
        right = rows.length;
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        if (start(rows[mid]) <= date) left = mid + 1;
        else right = mid;
    }
    return rows[left - 1];
}
function covering<T extends { startsOn: string; endsBefore?: string }>(
    rows: readonly T[],
    date: string,
) {
    const row = latest(rows, date, (r) => r.startsOn);
    return row && (!row.endsBefore || date < row.endsBefore) ? row : undefined;
}
export function priceOn(plan: Plan, date: string) {
    const row = latest(plan.prices, billingDate.parse(date), (p) => p.effectiveFrom);
    if (!row) throw new RangeError("No effective price on " + date);
    return row.amountMinor;
}
export function statusOn(plan: Plan, date: string) {
    billingDate.parse(date);
    const blocked = covering(plan.lifecycle, date);
    if (blocked) return blocked.kind;
    const segment = covering(plan.schedules, date);
    if (!segment) return date < plan.schedules[0].startsOn ? "scheduled" : "inactive";
    return segment.trialStartsOn && date < segment.anchor ? "trial" : "active";
}

function compare(a: string, b: string) {
    return a < b ? -1 : a > b ? 1 : 0;
}
export function occurrences(input: Workspace, window: DateWindow): Occurrence[] {
    checkWindow(window);
    // Reject overlapping segments and duplicate plans before deriving any events.
    const w = workspace.parse(input);
    const rows: Occurrence[] = [];
    for (const plan of w.plans) {
        for (const segment of plan.schedules) {
            if (segment.startsOn >= window.until) break;
            const until =
                segment.endsBefore && segment.endsBefore < window.until
                    ? segment.endsBefore
                    : window.until;
            if (until <= window.from || segment.anchor >= until) continue;
            for (const date of billingDates(segment.anchor, segment.cycle, {
                from: window.from,
                until,
            })) {
                if (covering(plan.lifecycle, date)) continue;
                rows.push({
                    planId: plan.id,
                    name: plan.name,
                    category: plan.category,
                    date,
                    cycle: segment.cycle,
                    currency: w.currency,
                    amountMinor: priceOn(plan, date),
                    trialConversion: !!segment.trialStartsOn && date === segment.anchor,
                });
            }
        }
    }
    return rows.sort(
        (a, b) =>
            compare(a.date, b.date) ||
            compare(a.name, b.name) ||
            compare(a.planId, b.planId),
    );
}
export function upcomingCharges(w: Workspace, clock?: Clock) {
    return occurrences(w, upcomingWindow(w.timeZone, clock));
}
