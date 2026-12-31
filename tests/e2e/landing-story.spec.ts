import { expect, test } from "@playwright/test";

for (const width of [320, 375, 1280]) {
    test("calendar and price comparison at " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 812 });
        await page.emulateMedia({
            reducedMotion: width === 375 ? "reduce" : "no-preference",
            colorScheme: width === 320 ? "dark" : "light",
        });
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        const grid = page.locator(".cal-days");
        if (width < 400) {
            await expect(page.locator("#date-2026-12-12")).toBeInViewport();
            expect((await grid.boundingBox())!.y).toBeLessThan(650);
        }
        const story = page.locator(".price-story");
        const rates = story.locator(".bars strong");
        const before = await rates.allTextContents();
        expect(before).toHaveLength(6);
        const result = story.getByRole("status");
        await expect(result).toContainText("$684.64");
        const bar = story.locator(".stacked span").first();
        await expect(bar).toHaveCSS(
            "transition-duration",
            width === 375 ? "0s" : "0.18s",
        );
        for (const [price, annual, december, delta] of [
            ["$13.99", "$708.64", "$47.47", "$24.00 more per year"],
            ["$16.99", "$744.64", "$50.47", "$60.00 more per year"],
            ["$11.99", "$684.64", "$45.47", "Original sample price"],
        ]) {
            const button = story.getByRole("button", { name: price });
            await button.press("Enter");
            await expect(button).toBeFocused();
            await expect(button).toHaveAttribute("aria-pressed", "true");
            await expect(result).toContainText(annual);
            await expect(result).toContainText(delta);
            await expect(rates).toHaveText([...before.slice(0, 5), december]);
            const dates = (await story.locator(".history p").allTextContents()).map(
                (text) => text.slice(0, 10),
            );
            expect(dates).toEqual([...dates].sort());
            await expect(page.locator(".bill strong")).toHaveText("$45.47");
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(width);
        }
        expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
    });
}

test("small calendar controls fit and the workspace uses the space above navigation", async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const today = page.getByRole("button", { name: "Today", exact: true });
    await expect(today).toHaveCSS("white-space", "nowrap");
    expect(await today.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.goto("/app");
    await expect(page.locator(".cal-days")).toBeVisible();
    const main = (await page.locator(".shell-main").boundingBox())!;
    const nav = (await page.locator(".shell-nav").boundingBox())!;
    expect(Math.abs(main.y + main.height - nav.y)).toBeLessThan(1);
});
