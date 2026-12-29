import { expect, it } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import { changes, insights } from "../../src/domain/insights";
import { selectedSavings } from "../../src/domain/forecasts";

it("reconciles stacked charges and previews savings without modifying plans", () => {
    const w = structuredClone(demo.workspace);
    const data = insights(w, demo.today, 6);
    expect(data.months.map((m) => m.total)).toEqual([2947, 4147, 4147, 4247, 4547, 4547]);
    for (const m of data.months)
        expect([...m.byPlan.values()].reduce((a, b) => a + b, 0)).toBe(m.total);
    expect(data).toMatchObject({ total: 24582, average: 4097, hasTrend: true });
    expect(data.rates.categories.map((c) => c.monthly)).toEqual([3906, 1500, 299]);
    const ids = w.plans
        .filter((p) => ["Spotify", "Amazon Prime", "Duolingo Max"].includes(p.name))
        .map((p) => p.id);
    expect(selectedSavings(data.rates, ids)).toMatchObject({
        annual: 28288,
        monthly: 2357,
    });
    expect(selectedSavings(data.rates, []).annual).toBe(0);
    expect(w).toEqual(demo.workspace);
});
it("separates unknown months, known zeros and partial history", () => {
    const w = { ...single.workspace, trackingStart: "2026-11-16" };
    const data = insights(w, single.today, 12);
    expect(data.months.slice(-3).map((m) => m.total)).toEqual([null, 0, 1199]);
    expect(data.months.at(-2)?.partial).toBe(true);
    expect(data).toMatchObject({ knownMonths: 2, average: 600, hasTrend: false });
});
it("groups repeated weekly charges and never invents price events from frequency", () => {
    const p = single.workspace.plans[0];
    const w = {
        ...single.workspace,
        trackingStart: "2026-10-01",
        plans: [
            {
                ...p,
                schedules: [
                    {
                        startsOn: "2026-10-01",
                        anchor: "2026-10-01",
                        cycle: "weekly" as const,
                    },
                ],
                prices: [{ effectiveFrom: "2026-10-01", amountMinor: 500 }],
            },
        ],
    };
    const data = insights(w, "2026-12-27", 6);
    expect(data.months.at(-1)?.byPlan.get(p.id)).toBe(2500);
    expect(data.history.map((e) => e.action)).toEqual(["Added"]);
});
it("orders effective changes and skips a resume when cancellation starts", () => {
    const p = demo.workspace.plans[1];
    const w = {
        ...demo.workspace,
        plans: [
            {
                ...p,
                prices: [...p.prices, { effectiveFrom: "2026-11-01", amountMinor: 999 }],
                lifecycle: [
                    {
                        kind: "paused" as const,
                        startsOn: "2026-11-03",
                        endsBefore: "2026-11-12",
                    },
                    {
                        kind: "cancelled" as const,
                        startsOn: "2026-11-12",
                        endsBefore: "2026-12-01",
                    },
                ],
            },
        ],
    };
    expect(changes(w, "2026-09-01", demo.today).map((e) => e.action)).toEqual([
        "Restarted",
        "Cancelled",
        "Paused",
        "Price decreased",
        "Price increased",
    ]);
});
