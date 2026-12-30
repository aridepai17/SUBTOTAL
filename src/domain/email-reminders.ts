import { z } from "zod";
import { id } from "./schema";

export const leads = [0, 1, 2, 3, 5, 7, 14] as const;
export const emailReminder = z.strictObject({
    enabled: z.boolean(),
    lead: z.literal(leads),
    version: id.nullable(),
});
export type EmailReminder = z.infer<typeof emailReminder>;
