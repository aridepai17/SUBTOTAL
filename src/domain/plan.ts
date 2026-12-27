import { z } from "zod";
import { amountMinor, billingDate, id, revision } from "./values";

export const cycle = z.enum(["weekly", "monthly", "quarterly", "yearly"]);
export const price = z.strictObject({ effectiveFrom: billingDate, amountMinor });
const bounds = { startsOn: billingDate, endsBefore: billingDate.optional() };
type Range = { startsOn: string; endsBefore?: string };
function ordered(ranges: Range[]) {
    return ranges.every(({ startsOn, endsBefore }, index) => {
        const prior = ranges[index - 1];
        return (
            (!endsBefore || startsOn < endsBefore) &&
            (!prior || (!!prior.endsBefore && prior.endsBefore <= startsOn))
        );
    });
}

// The trial converts on the anchor, which is the first payable date.
export const schedule = z
    .strictObject({
        ...bounds,
        cycle,
        anchor: billingDate,
        trialStartsOn: billingDate.optional(),
    })
    .refine(
        (s) =>
            s.startsOn <= s.anchor &&
            (!s.endsBefore || s.anchor < s.endsBefore) &&
            (!s.trialStartsOn ||
                (s.trialStartsOn === s.startsOn && s.trialStartsOn < s.anchor)),
        "Check the trial, anchor and exclusive end dates",
    );
export const lifecycle = z
    .strictObject({ ...bounds, kind: z.enum(["paused", "cancelled"]) })
    .refine((r) => !r.endsBefore || r.startsOn < r.endsBefore, "End must follow start");
const label = z.string().trim().min(1);
export const plan = z
    .strictObject({
        id,
        workspaceId: id,
        originId: id,
        revision,
        createdAt: z.iso.datetime(),
        name: label,
        category: label,
        serviceKey: label,
        tile: z.string().regex(/^#[0-9a-f]{6}$/i),
        paymentNickname: label.optional(),
        website: z
            .httpUrl()
            .refine((url) => {
                const parsed = URL.parse(url);
                return (
                    parsed?.protocol === "https:" && !parsed.username && !parsed.password
                );
            })
            .optional(),
        notes: z.string().optional(),
        schedules: z
            .array(schedule)
            .min(1)
            .refine(ordered, "Schedules must be ordered and disjoint"),
        prices: z
            .array(price)
            .min(1)
            .refine(
                (rows) =>
                    rows.every(
                        (row, i) => !i || rows[i - 1].effectiveFrom < row.effectiveFrom,
                    ),
                "Price dates must increase strictly",
            ),
        lifecycle: z
            .array(lifecycle)
            .refine(ordered, "Lifecycle periods must be ordered and disjoint"),
    })
    .superRefine((p, ctx) => {
        p.schedules.forEach((s, i) => {
            if (!p.prices.length || p.prices[0].effectiveFrom > s.anchor)
                ctx.addIssue({
                    code: "custom",
                    path: ["schedules", i, "anchor"],
                    message: "Missing price at first charge",
                });
        });
        const starts = new Set(p.schedules.map((s) => s.startsOn));
        p.lifecycle.forEach((r, i) => {
            if (r.kind === "cancelled" && r.endsBefore && !starts.has(r.endsBefore))
                ctx.addIssue({
                    code: "custom",
                    path: ["lifecycle", i, "endsBefore"],
                    message: "Restart requires a new schedule",
                });
        });
    });
export type Plan = z.infer<typeof plan>;
export type Cycle = z.infer<typeof cycle>;
