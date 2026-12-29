import { expect, test } from "@playwright/test";

test("preferences update the open landing calendar and persist", async ({
    page,
    context,
}) => {
    const landing = await context.newPage();
    await landing.goto("/");
    const reminder = landing.locator("[data-reminder]");
    await expect(reminder).toContainText("2 days before renewal");
    await page.goto("/app/settings");
    await page.getByRole("button", { name: /^monday$/i }).click();
    await expect(landing.locator(".cal-week span").first()).toHaveText("Mon");
    await expect(landing.locator(".cal-days > :nth-child(2)")).toHaveAttribute(
        "id",
        "date-2026-12-01",
    );
    await page.getByLabel("Reminder lead").selectOption("3");
    await expect(reminder).toContainText("3 days before renewal");
    await expect(reminder).toContainText("28/12/2026");
    await page.getByLabel("Date format").selectOption("iso");
    await expect(reminder).toContainText("2026-12-28");
    await page.getByLabel("Currency").selectOption("INR");
    await expect(page.getByText("Saved in this browser.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Currency")).toHaveValue("INR");
    await expect(page.getByLabel("Reminder lead")).toHaveValue("3");
    await expect(page.getByLabel("Date format")).toHaveValue("iso");
});

test("failed preference writes restore the previous value", async ({ page }) => {
    await page.goto("/app/settings");
    const lead = page.getByLabel("Reminder lead");
    await expect(lead).toHaveValue("2");
    await page.evaluate(() =>
        Object.defineProperty(indexedDB, "open", {
            configurable: true,
            value: () => {
                throw Error("blocked");
            },
        }),
    );
    await lead.selectOption("3");
    await expect(page.getByText(/Could not save/)).toBeVisible();
    await expect(lead).toHaveValue("2");
});
