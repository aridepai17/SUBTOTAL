import { expect, test } from "vitest";
import { emailReminder } from "../../src/domain/email-reminders";

const preference = { enabled: true, lead: 2, version: null };
test.each([0, 1, 2, 3, 5, 7, 14])("supports a %i day email lead", (lead) => {
    expect(emailReminder.parse({ ...preference, lead }).lead).toBe(lead);
});

test.each([
    { lead: -1 },
    { lead: 4 },
    { lead: "2" },
    { enabled: "true" },
    { version: "stale" },
    { email: "other@example.org" },
    { owner: crypto.randomUUID() },
])("rejects invalid reminder changes %o", (change) => {
    expect(emailReminder.safeParse({ ...preference, ...change }).success).toBe(false);
});
