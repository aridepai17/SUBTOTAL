import { matchesPlan } from "../domain/plan-editor";
import type { Workspace, Command } from "../domain/schema";
export type Choices = Record<string, "account" | "local" | "both">;
export function matches(local: Workspace, cloud: Workspace) {
    return local.plans.map((plan) => ({
        plan,
        match:
            cloud.plans.find((p) => p.originId === plan.originId) ??
            cloud.plans.find((p) => matchesPlan(p, plan)),
    }));
}
export function reconcile(
    local: Workspace,
    cloud: Workspace,
    choices: Choices,
): Command[] {
    if (local.context.kind !== "guest" || cloud.context.kind !== "account")
        throw Error("Invalid source or destination.");
    if (cloud.plans.length && local.currency !== cloud.currency)
        throw Error("The lists use different currencies. Amounts cannot be converted.");
    const writes: Command[] = [];
    const replaced = new Set<string>();
    for (const { plan, match } of matches(local, cloud)) {
        const choice = choices[plan.id];
        if (match && !choice) throw Error("Choose how to handle every match.");
        if (match && choice === "account") continue;
        const target = choice === "local" ? match : undefined;
        if (target && replaced.has(target.id))
            throw Error(
                "Two plans replace the same subscription. Keep both for one of them.",
            );
        if (target) replaced.add(target.id);
        writes.push({
            type: "putPlan",
            schemaVersion: 1,
            workspaceId: cloud.id,
            operationId: crypto.randomUUID(),
            expectedRevision: cloud.revision + writes.length,
            currency: local.currency,
            initializeCurrency: writes.length === 0 && !cloud.plans.length,
            plan: {
                ...plan,
                workspaceId: cloud.id,
                id: target?.id ?? crypto.randomUUID(),
                originId:
                    target?.originId ??
                    (match?.originId === plan.originId
                        ? crypto.randomUUID()
                        : plan.originId),
                createdAt: target?.createdAt ?? plan.createdAt,
                revision: target?.revision ?? 0,
            },
        });
    }
    return writes;
}
