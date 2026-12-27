import { expect, it } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import {
    monthTotals,
    landingSummary,
    rangeTotals,
    upcomingTotals,
} from "../../src/domain/totals";
import original from "../fixtures/demo.json";
import tablet from "../fixtures/single.json";
const clock = () => new Date(demo.today);
it.each([
    [demo, original],
    [single, tablet],
] as const)(
    "reconciles month and upcoming buckets",
    ({ workspace: w, today }, fixture) => {
        const now = () => new Date(today);
        const expected = fixture.expectedMinor;
        expect(monthTotals(w, today, now)).toMatchObject({
            elapsed: expected.elapsed,
            remaining: expected.remaining,
            total: expected.elapsed + expected.remaining,
        });
        expect(upcomingTotals(w, now).total).toBe(expected.next30);
    },
);
it("keeps browsed months independent from today", () => {
    expect(monthTotals(demo.workspace, "2026-07-31", clock)).toMatchObject({
        remaining: 0,
        elapsed: 2947,
    });
    expect(monthTotals(demo.workspace, "2027-01-01", clock).elapsed).toBe(0);
});
it("reconciles a collapsed preview with its full ledger", () => {
    const card = landingSummary(demo.workspace, clock);
    expect(card.visible.map((r) => r.name)).toEqual([
        "iCloud+",
        "Duolingo Max",
        "Netflix",
    ]);
    expect(card).toMatchObject({ count: 6, moreTotal: 16599, total: 21446 });
    expect(card.more).toHaveLength(3);
});
it("keeps unknown months out of both range averages", () => {
    for (const length of [6, 12] as const) {
        const result = rangeTotals(demo.workspace, length, clock);
        expect(result).toMatchObject({ total: 24582, average: 4097, knownMonths: 6 });
        expect(result.months.map((m) => m.total)).toEqual([
            ...Array(length - 6).fill(null),
            ...original.expectedMinor.history,
        ]);
    }
});
it("distinguishes a known zero, a partial month and missing history", () => {
    const w = { ...single.workspace, plans: [] };
    const result = rangeTotals(w, 6, () => new Date("2027-01-10"));
    expect(result.months.slice(-2)).toMatchObject([
        { partial: true, total: 0 },
        { partial: false, total: 0 },
    ]);
    expect(result.average).toBe(0);
    expect(rangeTotals(w, 6, () => new Date("2026-10-01")).average).toBeNull();
});
