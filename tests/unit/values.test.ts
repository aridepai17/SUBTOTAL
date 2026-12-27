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
it.each(["USD", "EUR", "GBP", "CNY", "CHF", "AUD", "CAD", "HKD", "SGD", "INR"] as const)(
    "parses exact minor units for %s",
    (currency) => {
        expect(
            money.parse({ currency, amountMinor: priceInput(currency).parse("19.9") }),
        ).toEqual({
            currency,
            amountMinor: 1990,
        });
        expect(priceInput(currency).parse("19,90")).toBe(1990);
        expect(priceInput(currency).parse("0.29")).toBe(29);
    },
);
it.each(["0", "11.", "-1", "1.234", "1e2", "90071992547409.92"])(
    "rejects invalid price %s",
    (value) => {
        expect(priceInput("USD").safeParse(value).success).toBe(false);
    },
);
it("rejects unsupported currencies and fractional minor units", () => {
    expect(money.safeParse({ currency: "XYZ", amountMinor: 50 }).success).toBe(false);
    expect(money.safeParse({ currency: "INR", amountMinor: 0.5 }).success).toBe(false);
});

it("stores yen in whole units and rejects fractional and grouped inputs", () => {
    const yen = priceInput("JPY");
    expect(yen.parse("1200")).toBe(1200);
    for (const value of ["1.5", "1,5", "1200.00", "1,200", "0"])
        expect(yen.safeParse(value).success).toBe(false);
});
it.each(["1,234", "1,234.56", "1.234,56"])(
    "rejects ambiguous grouped price %s",
    (input) => {
        expect(priceInput("EUR").safeParse(input).success).toBe(false);
    },
);
