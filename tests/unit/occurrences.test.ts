import { it, expect } from "vitest";
import { single, demo } from "../../src/fixtures/samples";
import { currency, type Plan } from "../../src/domain/schema";
import {
    occurrences,
    priceOn,
    statusOn,
    upcomingCharges,
} from "../../src/domain/occurrences";
const base = single.workspace.plans[0];
const from = "2026-12-28",
    until = "2027-04-01";
const dates = (changes: Partial<Plan>) =>
    occurrences(
        { ...single.workspace, plans: [{ ...base, ...changes }] },
        { from, until },
    ).map((r) => r.date);
it("suppresses a pause without shifting the anchor or backfilling", () => {
    const changes: Partial<Plan> = {
        lifecycle: [{ kind: "paused", startsOn: "2027-01-28", endsBefore: "2027-03-28" }],
    };
    expect(dates(changes)).toEqual([from, "2027-03-28"]);
    expect(statusOn({ ...base, ...changes }, "2027-02-01")).toBe("paused");
});
it("restarts with a new cadence and preserves history", () => {
    const restart = "2027-03-25";
    const changes: Partial<Plan> = {
        schedules: [
            { ...base.schedules[0], endsBefore: restart },
            { startsOn: restart, anchor: restart, cycle: "weekly" },
        ],
        lifecycle: [{ kind: "cancelled", startsOn: "2027-01-28", endsBefore: restart }],
    };
    expect(dates(changes)).toEqual([from, restart]);
    expect(statusOn({ ...base, ...changes }, restart)).toBe("active");
});
it("converts once unless cancellation begins on conversion day", () => {
    const trial = demo.workspace.plans.find((p) => p.name === "Duolingo Max")!;
    const startsOn = "2027-01-02";
    expect(statusOn(trial, "2027-01-01")).toBe("trial");
    expect(statusOn(trial, startsOn)).toBe("active");
    const rows = occurrences({ ...demo.workspace, plans: [trial] }, { from, until });
    expect(rows.map((r) => r.trialConversion)).toEqual([true, false, false]);
    const stopped: Plan = { ...trial, lifecycle: [{ kind: "cancelled", startsOn }] };
    expect(statusOn(stopped, startsOn)).toBe("cancelled");
    expect(occurrences({ ...demo.workspace, plans: [stopped] }, { from, until })).toEqual(
        [],
    );
});
it("applies a price change on the renewal date", () => {
    const prices = [...base.prices, { effectiveFrom: "2027-01-28", amountMinor: 1300 }];
    const rows = occurrences(
        { ...single.workspace, plans: [{ ...base, prices }] },
        { from, until },
    );
    expect(rows.map((r) => r.amountMinor)).toEqual([1199, 1300, 1300, 1300]);
    expect(() => priceOn(base, "2026-12-27")).toThrow();
});
it("rejects overlapping segments and missing prices", () => {
    expect(() => dates({ schedules: [...base.schedules, ...base.schedules] })).toThrow();
    expect(() => dates({ prices: [] })).toThrow();
});
it.each(currency.options)("preserves %s integer amounts", (code) => {
    const rows = upcomingCharges(
        { ...single.workspace, currency: code },
        () => new Date(from),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ currency: code, date: from, amountMinor: 1199 });
});
it("orders ties by name then stable plan ID", () => {
    const plans = demo.workspace.plans
        .slice(0, 3)
        .map((p, i) => ({ ...p, name: i === 0 ? "Z" : "A", schedules: base.schedules }));
    const rows = occurrences({ ...demo.workspace, plans }, { from, until: "2026-12-29" });
    expect(rows.map((r) => r.planId)).toEqual([
        ...plans
            .slice(1)
            .map((p) => p.id)
            .sort(),
        plans[0].id,
    ]);
});
it("includes today through day 29 only", () => {
    const plans = demo.workspace.plans.slice(0, 3).map((p, i) => {
        const anchor = [from, "2027-01-26", "2027-01-27"][i];
        return {
            ...p,
            schedules: [{ startsOn: anchor, anchor, cycle: "yearly" as const }],
        };
    });
    expect(
        upcomingCharges({ ...demo.workspace, plans }, () => new Date(from)).map(
            (r) => r.date,
        ),
    ).toEqual([from, "2027-01-26"]);
});
