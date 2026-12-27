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
export const currency = z.enum(["USD", "INR"]);
export const amountMinor = z.int().positive();
export const money = z.strictObject({ currency, amountMinor });
export type Currency = z.infer<typeof currency>;
export type Money = z.infer<typeof money>;

// Both supported currencies have 100 minor units. Parse decimal text exactly.
export const priceInput = z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/)
    .transform((raw) => {
        const [whole, fraction = ""] = raw.split(".");
        return Number(whole + fraction.padEnd(2, "0"));
    })
    .pipe(amountMinor);
