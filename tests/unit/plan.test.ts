import { it, expect } from "vitest";
import { plan, type Plan } from "../../src/domain/plan";
const id = "01234567-0123-4123-8123-012345678901";
const start = "2026-01-31",
    end = "2026-04-30";
const row = { effectiveFrom: start, amountMinor: 999 };
const sample: Plan = {
    id,
    workspaceId: id,
    originId: id,
    revision: 0,
    createdAt: start + "T00:00:00Z",
    name: "Gym",
    serviceKey: "gym",
    tile: "#FFCC00",
    category: "Health",
    schedules: [{ startsOn: start, anchor: start, cycle: "monthly" }],
    prices: [row],
    lifecycle: [],
};
function valid(fields: Partial<Plan>) {
    return plan.safeParse({ ...sample, ...fields }).success;
}
it("accepts adjacent segments and a dated restart", () => {
    expect(
        valid({
            schedules: [
                { ...sample.schedules[0], endsBefore: end },
                { startsOn: end, anchor: end, cycle: "weekly" },
            ],
            lifecycle: [{ kind: "cancelled", startsOn: "2026-04-01", endsBefore: end }],
        }),
    ).toBe(true);
});
it("rejects duplicate, reversed and missing prices", () => {
    expect(valid({ prices: [row, { ...row, amountMinor: 500 }] })).toBe(false);
    expect(valid({ prices: [row, { ...row, effectiveFrom: "2025-01-01" }] })).toBe(false);
    expect(valid({ prices: [{ ...row, effectiveFrom: end }] })).toBe(false);
});
it("rejects overlapping schedules and lifecycle periods", () => {
    expect(valid({ schedules: [...sample.schedules, ...sample.schedules] })).toBe(false);
    expect(
        valid({
            lifecycle: [
                { kind: "paused", startsOn: start },
                { kind: "cancelled", startsOn: end },
            ],
        }),
    ).toBe(false);
});
it("rejects an invalid conversion or restart", () => {
    expect(valid({ schedules: [{ ...sample.schedules[0], trialStartsOn: start }] })).toBe(
        false,
    );
    expect(
        valid({ lifecycle: [{ kind: "cancelled", startsOn: start, endsBefore: end }] }),
    ).toBe(false);
});
it.each([
    "https://münchen.example",
    "https://[2001:db8::1]/",
    "https://example.org/a b",
    "https://example.org/?email=a@b",
    "HTTPS://example.org:8443/path",
    "https://%65xample.org",
    "https://@example.org",
    "https:///example.org",
])("preserves supported website %s", (website) => {
    expect(plan.parse({ ...sample, website }).website).toBe(website);
});
it.each([
    "broken",
    "http://example.org",
    "https://name:pass@example.org",
    "https://user@example.org",
    "https://[not-an-ip]/",
    "https://example.org:99999",
    "https://",
    "https://us\ter@example.org",
    "javascript:alert(1)",
])("rejects invalid website %s", (website) => expect(valid({ website })).toBe(false));
