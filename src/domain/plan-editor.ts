import { correction } from "./detail";
import {
    billingDate,
    cycle,
    plan,
    priceInput,
    fractionDigits,
    type Plan,
    type Workspace,
    type Currency,
} from "./schema";
import { billingDates } from "./recurrence";
import { priceOn } from "./occurrences";
import { nextCharge } from "./agenda";

export function matchesPlan(a: Plan, b: Plan) {
    const x = a.schedules.at(-1)!,
        y = b.schedules.at(-1)!;
    const same =
        (a.serviceKey !== "custom" && a.serviceKey === b.serviceKey) ||
        a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
    return a.id !== b.id && same && x.cycle === y.cycle && x.anchor === y.anchor;
}
function decimal(value: number, code: Currency) {
    const digits = fractionDigits[code];
    if (!digits) return String(value);
    const raw = String(value).padStart(digits + 1, "0");
    return raw.slice(0, -digits) + "." + raw.slice(-digits);
}
export function startDraft(w: Workspace, date: string, today: string, old?: Plan) {
    const s = old?.schedules.at(-1);
    const price = old?.prices.at(-1);
    return {
        name: old?.name ?? "",
        tile: old?.tile ?? "#8CFF98",
        serviceKey: old?.serviceKey ?? "custom",
        category: old?.category ?? "Other",
        nickname: old?.paymentNickname ?? "",
        website: old?.website ?? "",
        notes: old?.notes ?? "",
        amount: price ? decimal(price.amountMinor, w.currency) : "",
        currency: w.currency,
        cycle: s?.cycle ?? "monthly",
        anchor: s?.anchor ?? date,
        trial: !!s?.trialStartsOn,
        trialStart: s?.trialStartsOn ?? today,
        effective: "",
        confirmed: false,
    };
}
export type Draft = ReturnType<typeof startDraft>;
export function hasPriceEdit(d: Draft, old: Plan, priceOnly = false) {
    return (
        priceOnly ||
        d.effective !== "" ||
        priceInput(d.currency).safeParse(d.amount).data !== old.prices.at(-1)!.amountMinor
    );
}
export class FieldIssue extends Error {
    constructor(
        readonly field: keyof Draft,
        message: string,
    ) {
        super(message);
    }
}
export function prepare(
    w: Workspace,
    d: Draft,
    today: string,
    identity: { id: string; createdAt: string },
    old?: Plan,
    priceOnly = false,
) {
    const name = d.name.trim();
    if (!name) throw new FieldIssue("name", "Enter a service name.");
    const price = priceInput(d.currency).safeParse(d.amount);
    if (!price.success)
        throw new FieldIssue(
            "amount",
            "Enter a positive amount in " +
                d.currency +
                " with up to " +
                fractionDigits[d.currency] +
                " decimal places.",
        );
    const amountMinor = price.data;
    if (!billingDate.safeParse(d.anchor).success || d.anchor >= "9999-12-01")
        throw new FieldIssue("anchor", "Choose a valid billing date.");
    if (
        d.trial &&
        (!billingDate.safeParse(d.trialStart).success || d.trialStart >= d.anchor)
    )
        throw new FieldIssue(
            old ? "anchor" : "trialStart",
            "Start the free trial before its conversion date.",
        );
    if (!d.category.trim()) throw new FieldIssue("category", "Enter a category.");
    if (d.website.trim() && !plan.shape.website.safeParse(d.website.trim()).success)
        throw new FieldIssue("website", "Enter an HTTPS address without login details.");
    const last = old?.schedules.at(-1);
    const changed = last && (last.anchor !== d.anchor || last.cycle !== d.cycle);
    const segment = {
        startsOn: d.trial ? d.trialStart : d.anchor,
        anchor: d.anchor,
        cycle: cycle.parse(d.cycle),
        ...(d.trial ? { trialStartsOn: d.trialStart } : {}),
    };
    let schedules: Plan["schedules"] = old?.schedules ?? [segment];
    let prices = old?.prices ?? [{ effectiveFrom: d.anchor, amountMinor }];
    let previous: string | undefined;
    // A future first charge has no billed history to close. Moving it
    // must not leave the original conversion on the calendar.
    if (
        old &&
        last &&
        changed &&
        schedules.length === 1 &&
        last.anchor > today &&
        !last.endsBefore &&
        !old.lifecycle.length
    ) {
        if (d.anchor < today)
            throw new FieldIssue("anchor", "Choose today or a future date.");
        schedules = [segment];
        if (prices[0].effectiveFrom > d.anchor)
            prices = [{ ...prices[0], effectiveFrom: d.anchor }, ...prices.slice(1)];
    } else if (old && last && changed) {
        if (last.endsBefore || d.anchor <= last.anchor || d.anchor < today)
            throw new FieldIssue(
                "anchor",
                "Choose a new billing date after the previous anchor and no earlier than today.",
            );
        schedules = [
            ...schedules.slice(0, -1),
            { ...last, endsBefore: d.anchor },
            { ...segment, startsOn: d.anchor, trialStartsOn: undefined },
        ];
        for (const date of billingDates(last.anchor, last.cycle, {
            from: last.anchor,
            until: d.anchor,
        })) {
            if (
                !old.lifecycle.some(
                    (b) => b.startsOn <= date && (!b.endsBefore || date < b.endsBefore),
                )
            )
                previous = date;
        }
    }
    const changing = old && hasPriceEdit(d, old, priceOnly);
    if (changing) {
        if (
            !billingDate.safeParse(d.effective).success ||
            d.effective < prices[0].effectiveFrom
        )
            throw new FieldIssue(
                "effective",
                "Choose an effective date on or after the first recorded price date.",
            );
        // The first price can move earlier when rescheduling an unbilled plan.
        if (priceOn({ ...old, prices }, d.effective) === amountMinor)
            throw new FieldIssue("amount", "Enter a different price for this date.");
        prices = [
            ...prices.filter((p) => p.effectiveFrom !== d.effective),
            { effectiveFrom: d.effective, amountMinor },
        ].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
    }
    const record = plan.parse(
        priceOnly && old
            ? { ...old, prices }
            : {
                  ...old,
                  ...identity,
                  originId: old?.originId ?? identity.id,
                  workspaceId: w.id,
                  revision: old?.revision ?? 0,
                  name,
                  tile: d.tile,
                  category: d.category.trim(),
                  serviceKey: d.serviceKey,
                  paymentNickname: d.nickname.trim() || undefined,
                  website: d.website.trim() || undefined,
                  notes: d.notes.trim() || undefined,
                  schedules,
                  prices,
                  lifecycle: old?.lifecycle ?? [],
              },
    );
    const next = nextCharge({ ...w, plans: [record] }, today);
    return {
        record,
        previous,
        firstNew: changed ? nextCharge({ ...w, plans: [record] }, d.anchor) : undefined,
        nextCycle: next
            ? record.schedules.find(
                  (s) => s.startsOn <= next && (!s.endsBefore || next < s.endsBefore),
              )?.cycle
            : undefined,
        next,
        rate: next ? priceOn(record, next) : undefined,
        affected: changing ? correction(w, old, today, d.effective, amountMinor) : [],
        amountMinor,
        duplicate: w.plans.some((p) => matchesPlan(p, record)),
    };
}
