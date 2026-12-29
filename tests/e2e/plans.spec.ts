import { test, expect } from "@playwright/test";
test("a custom plan survives reload and an edit preserves the original rate", async ({
    page,
}) => {
    await page.goto("/app?month=2026-10");
    await page.locator("#date-2026-10-12").click();
    await page.getByText("Add on this date").click();
    await page.getByLabel("Service", { exact: true }).fill("Music");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("8");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByText("Continue with custom service").click();
    await expect(page.getByLabel(/Monthly price/)).toHaveValue("8");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await page.reload();
    await page.locator(".agenda-row a").first().click();
    await page.getByText("Edit subscription").click();
    await page.getByLabel("Service", { exact: true }).fill("Music Plus");
    await page.getByLabel(/Monthly price/).fill("10");
    await page.getByText("Save changes").click();
    await expect(page.getByLabel("Price effective date")).toBeFocused();
    await page.getByLabel("Price effective date").fill("2026-11-01");
    await page.getByLabel("Confirm historical correction").check();
    await page.getByText("Save changes").click();
    await expect(page.locator("h1")).toHaveText("Music Plus");
    await page.goto("/app?month=2026-10");
    await expect(page.locator(".agenda-row")).toContainText("$8.00");
    await page.getByLabel("Next month").click();
    await expect(page.locator(".agenda-row")).toContainText("$10.00");
});
test("preset trial supports zero-decimal currency and guarded undo", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("spot");
    await page.getByRole("button", { name: /Spotify/ }).click();
    await page.getByRole("combobox", { name: "Currency" }).selectOption("JPY");
    await page.getByRole("combobox", { name: "Billing cycle" }).selectOption("yearly");
    await page.getByLabel(/Yearly price/).fill("1200");
    await page.getByLabel("Free trial").check();
    await page.getByLabel("Trial conversion date").fill("2035-01-31");
    await expect(page.locator(".plan-preview")).toContainText("31/01/2035");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Spotify/ })).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
});

test("matching accounts require confirmation before a second save", async ({ page }) => {
    await page.goto("/app/subscriptions");
    for (const amount of ["8", "9"]) {
        await page.getByRole("button", { name: "Add subscription" }).click();
        await page.getByRole("button", { name: "Netflix" }).click();
        await page
            .getByRole("dialog")
            .getByLabel(/Monthly price/)
            .fill(amount);
        await page.getByText("Save subscription").click();
        if (amount === "9") {
            const confirm = page.getByRole("checkbox", { name: /matching plan/ });
            await expect(confirm).toBeFocused();
            await confirm.check();
            await page.getByText("Save subscription").click();
        }
        await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await expect(page.getByRole("link", { name: /Netflix/ })).toHaveCount(2);
});
