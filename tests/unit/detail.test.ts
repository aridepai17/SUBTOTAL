import { expect, test } from "vitest";
import { demo } from "../../src/fixtures/samples";
import { planDetail } from "../../src/domain/detail";
import { startDraft, prepare } from "../../src/domain/plan-editor";
const { workspace: w, today } = demo;
const p = w.plans.find((p) => p.name === "Spotify")!;
function change(effective: string) {
    return prepare(
        w,
        { ...startDraft(w, today, today, p), effective, amount: "14" },
        today,
        { id: p.id, createdAt: p.createdAt },
        p,
        true,
    );
}
test("Spotify history uses each billed rate and excludes today", () => {
    const info = planDetail(w, p, today);
    expect(info.rows.map((r) => r.amountMinor)).toEqual([
        1199, 1199, 1199, 1099, 1099, 1099,
    ]);
    expect(info.total).toBe(6894);
    expect(planDetail(w, p, "2026-12-16").rows[0].date).toBe("2026-11-16");
});
test("a scheduled rate affects the next bill separately from today's equivalent", () => {
    const result = change("2027-01-01");
    expect(result.affected).toEqual([]);
    expect(planDetail(w, result.record, today)).toMatchObject({
        total: 6894,
        next: 1400,
        annual: 14388,
        date: "2027-01-16",
    });
});
test("a correction stops at the next price and keeps subsequent renewals", () => {
    const result = change("2026-08-01");
    expect(result.affected.map((r) => r.date)).toEqual(["2026-08-16", "2026-09-16"]);
    expect(result.record.prices.map((r) => r.amountMinor)).toEqual([1099, 1400, 1199]);
    expect(change("2026-10-01").record.prices.map((r) => r.amountMinor)).toEqual([
        1099, 1400,
    ]);
});

test("full editor applies a dated correction equal to the latest price", () => {
    const draft = startDraft(w, today, today, p);
    const result = prepare(
        w,
        { ...draft, effective: "2026-08-01" },
        today,
        { id: p.id, createdAt: p.createdAt },
        p,
    );
    expect(result.affected.map((r) => r.date)).toEqual(["2026-08-16", "2026-09-16"]);
    expect(result.record.prices).toEqual([
        { effectiveFrom: "2026-07-16", amountMinor: 1099 },
        { effectiveFrom: "2026-08-01", amountMinor: 1199 },
        { effectiveFrom: "2026-10-01", amountMinor: 1199 },
    ]);
    expect(planDetail(w, result.record, today).total).toBe(7094);
});

test("dated edits compare the price at the effective date in both editors", () => {
    const draft = startDraft(w, today, today, p);
    const identity = { id: p.id, createdAt: p.createdAt };
    const same = { ...draft, effective: "2026-08-01", amount: "10.99" };
    for (const priceOnly of [false, true]) {
        expect(() => prepare(w, same, today, identity, p, priceOnly)).toThrow(
            "Enter a different price for this date.",
        );
    }
    expect(() =>
        prepare(w, { ...draft, effective: "2026-07-01" }, today, identity, p),
    ).toThrow(/effective/);
    const renamed = prepare(w, { ...draft, name: "Spotify Plus" }, today, identity, p);
    expect(renamed.record.prices).toEqual(p.prices);
    expect(renamed.affected).toEqual([]);
});
