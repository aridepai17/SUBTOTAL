import { it, expect } from "vitest";
import { billingDates, addDays } from "../../src/domain/recurrence";
it.each([29, 30, 31])("restores day %i after February", (day) => {
    const start = "2027-01-" + day;
    expect([
        ...billingDates(start, "monthly", { from: start, until: "2027-04-01" }),
    ]).toEqual([start, "2027-02-28", "2027-03-" + day]);
});
it("restores leap day after three short years", () => {
    expect([
        ...billingDates("2024-02-29", "yearly", {
            from: "2025-01-01",
            until: "2029-01-01",
        }),
    ]).toEqual(["2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"]);
});
it("aligns quarters to the original month", () => {
    expect([
        ...billingDates("2026-11-30", "quarterly", {
            from: "2027-01-01",
            until: "2027-08-30",
        }),
    ]).toEqual(["2027-02-28", "2027-05-30"]);
});
it("seeks into a weekly series and excludes the upper boundary", () => {
    expect([
        ...billingDates("2025-12-25", "weekly", {
            from: "2026-01-01",
            until: "2026-02-05",
        }),
    ]).toEqual(["2026-01-01", "2026-01-08", "2026-01-15", "2026-01-22", "2026-01-29"]);
});
it("accepts empty windows and rejects reversed or impossible dates", () => {
    const from = "2027-02-01";
    expect([...billingDates(from, "monthly", { from, until: from })]).toEqual([]);
    expect(() => [
        ...billingDates(from, "monthly", { from, until: "2027-01-01" }),
    ]).toThrow();
    expect(() => addDays("2027-02-29", 1)).toThrow();
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
});
