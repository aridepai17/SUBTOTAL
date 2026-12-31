import { expect, test } from "@playwright/test";

test("guest actions have full touch targets on narrow phones", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const [url, name] of [
        ["/app/settings", "Sign in"],
        ["/app/insights", "Explore the demo"],
    ]) {
        await page.goto(url);
        const link = page.locator("main").getByRole("link", { name, exact: true });
        await expect(link).toBeVisible();
        await link.scrollIntoViewIfNeeded();
        const bounds = (await link.boundingBox())!;
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.x).toBeGreaterThanOrEqual(16);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(304);
    }
});
