import { nextCharge } from "./agenda";
import { annualFactor } from "./forecasts";
import { occurrences, priceOn, statusOn } from "./occurrences";
import type { Plan, Workspace } from "./schema";
import { checkedMinor } from "./totals";

export function payments(w: Workspace, p: Plan, today: string) {
    const from = p.schedules[0].anchor;
    return from < today
        ? occurrences({ ...w, plans: [p] }, { from, until: today }).reverse()
        : [];
}
export function planDetail(w: Workspace, p: Plan, today: string) {
    const rows = payments(w, p, today);
    const total = rows.reduce((n, r) => checkedMinor(n + r.amountMinor), 0);
    const date = nextCharge({ ...w, plans: [p] }, today);
    const status = statusOn(p, today);
    const segment =
        p.schedules.find(
            (s) => s.startsOn <= today && (!s.endsBefore || today < s.endsBefore),
        ) ??
        p.schedules.find((s) => s.startsOn > today) ??
        p.schedules.at(-1)!;
    const at =
        status === "trial" || today < p.prices[0].effectiveFrom ? segment.anchor : today;
    const rate = priceOn(p, at);
    const annual = checkedMinor(rate * annualFactor[segment.cycle]);
    return {
        rows,
        total,
        date,
        status,
        segment,
        rate,
        annual,
        monthly: Math.round(annual / 12),
        next: date ? priceOn(p, date) : undefined,
    };
}
export function correction(
    w: Workspace,
    p: Plan,
    today: string,
    date: string,
    amount: number,
) {
    if (date >= today) return [];
    const boundary = p.prices.find((r) => r.effectiveFrom > date)?.effectiveFrom;
    const until = boundary && boundary < today ? boundary : today;
    return occurrences({ ...w, plans: [p] }, { from: date, until }).filter(
        (r) => r.amountMinor !== amount,
    );
}
