import { it, expect } from "vitest";
import { billingDate, money, priceInput } from "../../src/domain/values";
it.each([
    "2026-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-2-01",
    "0000-01-01",
    "2026-01-01T00:00:00Z",
])("rejects invalid billing date %s", (value) => {
    expect(billingDate.safeParse(value).success).toBe(false);
});
it("preserves a leap day without timezone conversion", () => {
    expect(billingDate.parse("2028-02-29")).toBe("2028-02-29");
});
it.each(["USD", "INR"])("parses exact minor units for %s", (currency) => {
    expect(money.parse({ currency, amountMinor: priceInput.parse("19.9") })).toEqual({
        currency,
        amountMinor: 1990,
    });
    expect(priceInput.parse("0.29")).toBe(29);
});
it.each(["0", "11.", "-1", "1.234", "1e2", "90071992547409.92"])(
    "rejects invalid price %s",
    (value) => {
        expect(priceInput.safeParse(value).success).toBe(false);
    },
);
it("rejects unsupported currencies and fractional minor units", () => {
    expect(money.safeParse({ currency: "XYZ", amountMinor: 50 }).success).toBe(false);
    expect(money.safeParse({ currency: "INR", amountMinor: 0.5 }).success).toBe(false);
});
