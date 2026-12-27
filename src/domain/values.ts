import { z } from "zod";

export const schemaVersion = z.literal(1);
export const revision = z.int().nonnegative();
export const id = z.uuid().toLowerCase();
export const billingDate = z.iso
    .date()
    .refine(
        (date) => !date.startsWith("0000"),
        "Use a calendar date from year 0001 onward",
    );
export const currency = z.enum([
    "USD",
    "EUR",
    "JPY",
    "GBP",
    "CNY",
    "CHF",
    "AUD",
    "CAD",
    "HKD",
    "SGD",
    "INR",
]);
export const amountMinor = z.int().positive();
export const money = z.strictObject({ currency, amountMinor });
export type Currency = z.infer<typeof currency>;
export type Money = z.infer<typeof money>;

// Use the workspace currency before parsing the input. Never rescale stored values.
export const fractionDigits = {
    USD: 2,
    EUR: 2,
    JPY: 0,
    GBP: 2,
    CNY: 2,
    CHF: 2,
    AUD: 2,
    CAD: 2,
    HKD: 2,
    SGD: 2,
    INR: 2,
} as const satisfies Record<Currency, number>;

export function priceInput(code: Currency) {
    const digits = fractionDigits[currency.parse(code)];
    return z
        .string()
        .trim()
        .regex(digits === 0 ? /^\d+$/ : /^\d+(?:[.,]\d{1,2})?$/)
        .transform((raw) => {
            const [whole, fraction = ""] = raw.split(/[.,]/);
            return Number(whole + fraction.padEnd(digits, "0"));
        })
        .pipe(amountMinor);
}
