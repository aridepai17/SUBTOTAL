import { nextCharge } from "./agenda";
import { occurrences, priceOn } from "./occurrences";
import { billingDate, plan, priceInput, type Plan, type Workspace } from "./schema";

export function cancellation(p: Plan) {
    return p.lifecycle.find((b) => b.kind === "cancelled" && !b.endsBefore);
}

function checkDate(date: string) {
    if (!billingDate.safeParse(date).success || date >= "9999-12-01")
        throw Error("Choose a valid billing date.");
}

export function cancelPlan(p: Plan, date: string) {
    checkDate(date);
    const earliest =
        p.lifecycle.filter((b) => b.kind === "cancelled").at(-1)?.endsBefore ??
        p.schedules[0].startsOn;
    if (cancellation(p) || date < earliest)
        throw Error("Choose a date on or after " + earliest + ".");
    const lifecycle = p.lifecycle
        .filter((b) => b.startsOn < date)
        .map((b) =>
            b.endsBefore && b.endsBefore <= date ? b : { ...b, endsBefore: date },
        );
    return plan.parse({
        ...p,
        lifecycle: [...lifecycle, { kind: "cancelled", startsOn: date }],
    });
}

export function restartPlan(
    w: Workspace,
    p: Plan,
    today: string,
    date: string,
    amount: string,
) {
    checkDate(date);
    const stop = cancellation(p);
    if (!stop || stop.startsOn > today || date <= stop.startsOn || date < today)
        throw Error("Choose today or a later date after cancellation.");
    const price = priceInput(w.currency).safeParse(amount);
    if (!price.success)
        throw Error(
            "Enter a positive price in " + w.currency + " with valid decimal places.",
        );
    const cycle =
        p.schedules.filter((s) => s.startsOn <= stop.startsOn).at(-1)?.cycle ??
        p.schedules[0].cycle;
    // Only periods with a payable anchor before restart can contain earlier bills.
    const schedules = p.schedules
        .filter((s) => s.anchor < date)
        .map((s) =>
            s.endsBefore && s.endsBefore <= date ? s : { ...s, endsBefore: date },
        );
    const prices = p.prices.filter((r) => r.effectiveFrom < date);
    return plan.parse({
        ...p,
        lifecycle: p.lifecycle.map((b) => (b === stop ? { ...b, endsBefore: date } : b)),
        schedules: [...schedules, { startsOn: date, anchor: date, cycle }],
        prices: [...prices, { effectiveFrom: date, amountMinor: price.data }],
    });
}

export function renewal(w: Workspace, p: Plan, from: string) {
    const date = nextCharge({ ...w, plans: [p] }, from);
    return date ? { date, amountMinor: priceOn(p, date) } : undefined;
}
export function cancellationPreview(w: Workspace, p: Plan, today: string, date: string) {
    const record = cancelPlan(p, date);
    const one = { ...w, plans: [p] };
    const last = occurrences(one, { from: p.schedules[0].startsOn, until: date }).at(-1);
    const removed = date < today ? occurrences(one, { from: date, until: today }) : [];
    return { record, last, first: renewal(w, p, date), removed };
}

export function undoCancellation(p: Plan, today: string) {
    const stop = cancellation(p);
    if (!stop || stop.startsOn <= today)
        throw Error("Only future cancellations can be undone.");
    // A pause clipped at the cancellation boundary still needs an explicit resume.
    const lifecycle = p.lifecycle
        .filter((b) => b !== stop)
        .map((b) =>
            b.kind === "paused" && b.startsOn <= today && b.endsBefore === stop.startsOn
                ? { ...b, endsBefore: undefined }
                : b,
        );
    return plan.parse({ ...p, lifecycle });
}
