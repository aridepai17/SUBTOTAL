import { expect, it } from "vitest";
import { demo, single } from "../../src/fixtures/samples";
import { forecast, savings } from "../../src/domain/forecasts";
import { currency } from "../../src/domain/schema";
import original from "../fixtures/demo.json";
import tablet from "../fixtures/single.json";
const clock = () => new Date(demo.today);
const w = demo.workspace;
it.each([
    [demo, original],
    [single, tablet],
] as const)("projects annual rates before rounding", ({ workspace, today }, fixture) => {
    const { annual, monthly } = fixture.expectedMinor;
    expect(forecast(workspace, () => new Date(today))).toMatchObject({ annual, monthly });
});
it("spreads Prime across months and excludes the unpaid trial", () => {
    const result = forecast(w, clock);
    expect(result.plans).toHaveLength(5);
    expect(result.categories.map((c) => [c.category, c.monthly])).toEqual([
        ["Entertainment", 3906],
        ["Work", 1500],
        ["Storage", 299],
    ]);
    expect(forecast(w, () => new Date("2027-01-02")).annual).toBe(68464 + 2999 * 12);
});
it("deduplicates savings selections without changing the list", () => {
    const before = structuredClone(w);
    const ids = w.plans
        .filter((p) => ["Spotify", "Amazon Prime", "Duolingo Max"].includes(p.name))
        .map((p) => p.id);
    expect(savings(w, [...ids, ...ids], clock).annual).toBe(28288);
    expect(savings(w, [], clock).annual).toBe(0);
    expect(w).toEqual(before);
});
it.each(["paused", "cancelled"] as const)("excludes %s plans", (kind) => {
    const plans = w.plans.map((p) => ({
        ...p,
        lifecycle: [{ kind, startsOn: demo.today }],
    }));
    expect(forecast({ ...w, plans }, clock)).toMatchObject({
        annual: 0,
        monthly: 0,
        categories: [],
    });
});
it.each(currency.options)("uses integer rates in %s", (code) => {
    const plans = w.plans.slice(0, 4).map((p, i) => ({
        ...p,
        category: p.name,
        prices: [{ effectiveFrom: "2026-01-01", amountMinor: 101 }],
        schedules: [
            {
                ...p.schedules[0],
                cycle: (["weekly", "monthly", "quarterly", "yearly"] as const)[i],
            },
        ],
    }));
    const result = forecast({ ...w, currency: code, plans }, clock);
    expect(result.annual).toBe(101 * 69);
    expect(result.categories.reduce((total, c) => total + c.monthly, 0)).toBe(
        result.monthly,
    );
});
it("allocates a rounding tie deterministically", () => {
    const plans = w.plans.slice(0, 2).map((p) => ({
        ...p,
        category: p.name,
        prices: [{ effectiveFrom: "2026-01-01", amountMinor: 6 }],
        schedules: [{ ...p.schedules[0], cycle: "yearly" as const }],
    }));
    const a = forecast({ ...w, plans }, clock);
    expect(a.categories.map((c) => c.monthly)).toEqual([1, 0]);
    expect(forecast({ ...w, plans: plans.reverse() }, clock).categories).toEqual(
        a.categories,
    );
});
it("rejects unsafe annual totals", () => {
    const plans = [
        {
            ...w.plans[0],
            prices: [
                { effectiveFrom: "2026-01-01", amountMinor: Number.MAX_SAFE_INTEGER },
            ],
        },
    ];
    expect(() => forecast({ ...w, plans }, clock)).toThrow(RangeError);
});

it("uses the first renewal price for an active plan without a current rate", () => {
    const sample = structuredClone(w);
    const prime = sample.plans.find((plan) => plan.name === "Amazon Prime")!;
    const anchor = prime.schedules[0].anchor;
    prime.prices = [{ effectiveFrom: anchor, amountMinor: 13900 }];

    expect(forecast(sample, clock).annual).toBe(68464);
    expect(savings(sample, [prime.id], clock).annual).toBe(13900);
    expect(savings(sample, [sample.plans[0].id], clock).annual).toBe(1549 * 12);
});

it("keeps a current price until the renewal increase takes effect", () => {
    const sample = structuredClone(w);
    const prime = sample.plans.find((plan) => plan.name === "Amazon Prime")!;
    const anchor = prime.schedules[0].anchor;
    prime.prices.push({ effectiveFrom: anchor, amountMinor: 15900 });

    expect(savings(sample, [prime.id], clock).annual).toBe(13900);
    expect(savings(sample, [prime.id], () => new Date(anchor)).annual).toBe(15900);
});
