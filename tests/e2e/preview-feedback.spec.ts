import { expect, test } from "@playwright/test";

for (const width of [320, 1280]) {
    test(
        "preview explains charges without moving focus at " + width,
        async ({ page }) => {
            await page.setViewportSize({ width, height: 812 });
            await page.goto("/");
            await expect(page.locator("header .primary")).toHaveAttribute("href", "/app");
            await expect(
                page.getByRole("link", { name: /Take it for a spin/ }),
            ).toHaveAttribute("href", "/demo");
            const day = page.locator("#date-2026-12-31");
            const summary = page.locator(".day-summary");
            await expect(day).toHaveAccessibleName(
                /1 charge, \$2\.99, Upcoming, iCloud\+/,
            );
            await day.press("Enter");
            await expect(summary).toContainText("iCloud+");
            const grid = (await page.locator(".preview .cal-days").boundingBox())!;
            expect(
                Math.abs((await summary.boundingBox())!.y - grid.y - grid.height),
            ).toBeLessThan(1);
            await expect(summary).toContainText("$2.99");
            await expect(day).toBeFocused();
            await day.press("Escape");
            await expect(summary).toHaveText(/Select a date/);
            await page.locator("#date-2026-12-01").click();
            await expect(summary).toContainText("No scheduled charges");
            await page.getByRole("button", { name: "Next month" }).click();
            await expect(summary).toHaveText(/Select a date/);
            await page.getByRole("button", { name: "Will I get reminders?" }).click();
            await expect(page.getByText(/email reminder preferences/)).toBeVisible();
        },
    );
}
