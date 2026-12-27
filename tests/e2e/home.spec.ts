import { test, expect } from "@playwright/test";

for (const width of [375, 455, 851, 1280]) {
    test("loads the production preview at " + width + "px", async ({ page }) => {
        await page.setViewportSize({ width, height: 812 });
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const response = await page.goto("/");
        expect(response?.status()).toBe(200);
        await expect(page).toHaveTitle(/Subtotal/);
        await expect(page.getByRole("heading", { level: 1 })).toContainText(
            "Catch every charge",
        );
        await expect(page.locator("body")).toHaveCSS(
            "background-color",
            "rgb(140, 255, 152)",
        );
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        expect(errors).toEqual([]);
    });
}
