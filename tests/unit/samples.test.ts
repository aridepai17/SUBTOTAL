import { it, expect } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import { workspace, parseCommand } from "../../src/domain/schema";
import original from "../fixtures/demo.json";
import tablet from "../fixtures/single.json";
it.each([
    [demo, original],
    [single, tablet],
] as const)("matches Phase 0 billing inputs", (sample, reference) => {
    const w = sample.workspace;
    expect({
        today: sample.today,
        timeZone: w.timeZone,
        currency: w.currency,
        plans: w.plans.map((p) => ({
            name: p.name,
            category: p.category,
            anchor: p.schedules[0].anchor,
            cycle: p.schedules[0].cycle,
            trial: !!p.schedules[0].trialStartsOn,
            prices: p.prices.map((r) => ({
                start: r.effectiveFrom,
                minor: r.amountMinor,
            })),
        })),
    }).toEqual({
        today: reference.today,
        timeZone: reference.timeZone,
        currency: reference.currency,
        plans: reference.plans,
    });
});
it("isolates records and enforces one currency", () => {
    const w = single.workspace;
    const plan = w.plans[0];
    const base = {
        schemaVersion: 1,
        operationId: demo.workspace.id,
        expectedRevision: 0,
        workspaceId: w.id,
    };
    const put = { ...base, type: "putPlan", plan, currency: "USD" };
    expect(parseCommand(w, put)).toEqual(put);
    expect(() => parseCommand(w, { ...put, currency: "INR" })).toThrow(
        "Currency mismatch",
    );
    expect(() =>
        parseCommand(w, { ...base, type: "setCurrency", currency: "INR" }),
    ).toThrow("Currency locked");
    expect(() => parseCommand(w, { ...put, plan: demo.workspace.plans[0] })).toThrow();
    expect(workspace.safeParse({ ...w, plans: [plan, plan] }).success).toBe(false);
});
