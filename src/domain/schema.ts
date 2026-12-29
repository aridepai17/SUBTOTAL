import { z } from "zod";
import { plan } from "./plan";
import { billingDate, currency, id, revision, schemaVersion } from "./values";
export * from "./values";
export * from "./plan";

export const preferences = z.strictObject({
    weekStartsOn: z.enum(["sunday", "monday"]),
    dateFormat: z.enum(["day-first", "month-first", "iso"]),
    alertDays: z.int().nonnegative(),
});
const context = z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("demo") }),
    z.strictObject({ kind: z.literal("guest") }),
    z.strictObject({ kind: z.literal("account"), ownerId: id }),
]);
export const workspace = z
    .strictObject({
        schemaVersion,
        id,
        context,
        currency,
        revision,
        preferences,
        trackingStart: billingDate,
        timeZone: z.string().refine((value) => {
            try {
                new Intl.DateTimeFormat("en", { timeZone: value });
                return true;
            } catch {
                return false;
            }
        }, "Unknown time zone"),
        plans: z.array(plan),
    })
    .superRefine((w, ctx) => {
        const ids = new Set<string>();
        const origins = new Set<string>();
        w.plans.forEach((p, i) => {
            if (p.workspaceId !== w.id || ids.has(p.id) || origins.has(p.originId))
                ctx.addIssue({
                    code: "custom",
                    path: ["plans", i],
                    message: "Foreign workspace or duplicate identity",
                });
            ids.add(p.id);
            origins.add(p.originId);
        });
    });

const envelope = {
    schemaVersion,
    workspaceId: id,
    operationId: id,
    expectedRevision: revision,
};
export const command = z
    .discriminatedUnion("type", [
        z.strictObject({
            ...envelope,
            type: z.literal("putPlan"),
            currency,
            plan,
            initializeCurrency: z.boolean().optional(),
            confirmDuplicate: z.boolean().optional(),
        }),
        z.strictObject({
            ...envelope,
            type: z.literal("managePlans"),
            action: z.enum(["Pause", "Resume", "Delete"]),
            date: billingDate,
            ids: z
                .array(id)
                .min(1)
                .refine((ids) => new Set(ids).size === ids.length),
        }),
        z.strictObject({ ...envelope, type: z.literal("deletePlan"), planId: id }),
        z.strictObject({
            ...envelope,
            type: z.literal("restoreGuest"),
            currency,
            preferences,
            trackingStart: billingDate,
            timeZone: workspace.shape.timeZone,
            plans: z.array(plan),
        }),
        z.strictObject({ ...envelope, type: z.literal("setPreferences"), preferences }),
        z.strictObject({ ...envelope, type: z.literal("setCurrency"), currency }),
    ])
    .refine(
        (c) => c.type !== "putPlan" || c.plan.workspaceId === c.workspaceId,
        "Plan belongs to a different workspace",
    );

export type Workspace = z.infer<typeof workspace>;
export type Command = z.infer<typeof command>;

// Caller must supply a verified workspace. Persistence owns authorization and replay checks.
export function parseCommand(w: Workspace, input: unknown): Command {
    const c = command.parse(input);
    if (c.workspaceId !== w.id) throw new Error("Workspace mismatch");
    if (c.expectedRevision !== w.revision) throw new Error("Stale revision");
    if (c.type === "putPlan" && c.currency !== w.currency)
        throw new Error("Currency mismatch");
    if (c.type === "setCurrency" && c.currency !== w.currency && w.plans.length)
        throw new Error("Currency locked");
    if (c.type === "deletePlan" && !w.plans.some((p) => p.id === c.planId))
        throw new Error("Unknown plan");
    if (
        c.type === "putPlan" &&
        w.plans.some((p) => (p.id === c.plan.id) !== (p.originId === c.plan.originId))
    )
        throw new Error("Conflicting plan identity");
    return c;
}
