import { expect, test } from "@playwright/test";

test("opening a reminder link waits for confirmation and rejects invalid tokens", async ({
    page,
}) => {
    const response = await page.goto("/api/reminders/unsubscribe?token=invalid");
    expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
    await expect(page.getByRole("button", { name: "Unsubscribe" })).toBeVisible();
    const posted = page.waitForResponse(
        (r) =>
            r.request().method() === "POST" &&
            r.url().includes("/api/reminders/unsubscribe?token=invalid"),
    );
    await page.getByRole("button", { name: "Unsubscribe" }).click();
    expect((await posted).status()).toBe(400);
    await expect(page.getByText("Invalid link.")).toBeVisible();
});
test("public requests cannot start a worker or forge delivery events", async ({
    request,
}) => {
    expect([401, 503]).toContain((await request.post("/api/cron/reminders")).status());
    expect([400, 503]).toContain(
        (
            await request.post("/api/webhooks/resend", {
                data: { type: "email.delivered" },
            })
        ).status(),
    );
});
