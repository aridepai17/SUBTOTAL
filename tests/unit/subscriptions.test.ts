import { it, expect } from "vitest";
import { demo } from "../../src/fixtures/samples";
import { subscriptions, defaults } from "../../src/domain/subscriptions";
import { forecastOn } from "../../src/domain/forecasts";
const { workspace: w, today } = demo;
it("filters before counting statuses and leaves the forecast independent", () => {
    const result = subscriptions(w, today, {
        ...defaults,
        query: "  entertainment ",
        status: "trial",
    });
    expect(result.counts[1]).toBeGreaterThan(0);
    expect(result.rows).toHaveLength(result.counts[2]);
    expect(forecastOn(w, today).annual).toBe(68464);
});
it("orders by normalized price and puts missing renewals last", () => {
    const rows = subscriptions(w, today, { ...defaults, sort: "Monthly price" }).rows;
    expect(rows.findIndex((r) => r.plan.name === "Netflix")).toBeLessThan(
        rows.findIndex((r) => r.plan.name === "Amazon Prime"),
    );
    const copy = structuredClone(w);
    copy.plans[0].lifecycle = [{ kind: "paused", startsOn: today }];
    expect(subscriptions(copy, today, defaults).rows.at(-1)?.plan.id).toBe(
        copy.plans[0].id,
    );
});
