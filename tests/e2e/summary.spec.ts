import { test, expect } from "@playwright/test";
for (const width of [375, 1280]) {
    test("sample card reconciles and expands at " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 812 });
        await page.goto("/");
        const card = page.getByRole("region", { name: "Upcoming sample" });
        await expect(card).toContainText("$214.46");
        await expect(card).toContainText("6 charges");
        await expect(card.locator("li:visible")).toHaveCount(3);
        const toggle = card.locator("summary");
        await expect(toggle).toContainText("$165.99");
        await toggle.press("Enter");
        await expect(card.locator("li:visible")).toHaveCount(6);
        await expect(card.getByText("Amazon Prime")).toBeVisible();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await toggle.press("Space");
        await expect(card.locator("li:visible")).toHaveCount(3);
    });
}
