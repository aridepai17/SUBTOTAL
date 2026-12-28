import { test, expect } from "@playwright/test";

test("header Add rejects zero and saves a monthly plan", async ({ page }) => {
    await page.goto("/app/subscriptions");
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Cloud");
    const price = page.getByLabel(/Monthly price/);
    await price.fill("0");
    await page.getByText("Save subscription").click();
    await expect(page.getByText(/positive amount/)).toBeVisible();
    await price.fill("2.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Cloud/ })).toBeVisible();
});
