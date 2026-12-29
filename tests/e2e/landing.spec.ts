import { test, expect } from "@playwright/test";
for (const width of [375, 1280]) {
    test("landing navigation and sample selection at " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({
            reducedMotion: "reduce",
            colorScheme: width === 375 ? "dark" : "light",
        });
        await page.goto("/");
        await page.getByRole("link", { name: /See what it does/ }).click();
        await expect(page.locator("#calendar")).toBeFocused();
        const day = page.locator("#date-2026-12-31");
        const row = page.locator(".ledger .charge").filter({ hasText: "iCloud+" });
        await day.click();
        await expect(row).toHaveAttribute("aria-pressed", "true");
        for (const id of ["features", "privacy", "faq", "calendar"]) {
            await page
                .getByRole("navigation", { name: "Explore" })
                .locator('a[href="#' + id + '"]')
                .click();
            await expect(page.locator("#" + id)).toBeFocused();
        }
        await expect(row).toHaveAttribute("aria-pressed", "true");
        await day.click();
        await expect(row).toHaveAttribute("aria-pressed", "false");
        await page.getByLabel("Previous month").click();
        await expect(page.locator(".cal-toolbar")).toContainText("November 2026");
        await page.getByRole("button", { name: "Next 30 days" }).click();
        await expect(page.locator(".bill")).toContainText("$214.46");
        await page.getByRole("button", { name: "Month", exact: true }).click();
        await expect(page.locator(".cal-toolbar")).toContainText("November 2026");
        const date = page.locator("#date-2026-11-12");
        const charge = page.locator(".ledger .charge").filter({ hasText: "Netflix" });
        await date.press("Enter");
        await expect(charge).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Escape");
        await expect(date).toBeFocused();
        await expect(date).toHaveAttribute("aria-pressed", "false");
        await expect(charge).toHaveAttribute("aria-pressed", "false");
        await charge.press("Enter");
        await expect(date).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Escape");
        await expect(charge).toBeFocused();
        await expect(date).toHaveAttribute("aria-pressed", "false");
        const first = page.locator(".question button").first();
        await expect(first).toHaveAttribute("aria-expanded", String(width === 1280));
        await first.click();
        await expect(first).toHaveAttribute("aria-expanded", String(width !== 1280));
        expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
    });
}
test("demo edits stay separate from a returning guest", async ({ page }) => {
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByRole("button", { name: "Spotify" }).click();
    await page.getByLabel(/Monthly price/).fill("8");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Spotify/ })).toBeVisible();
    await page.goto("/");
    await expect(page.locator("header")).toContainText("Open the app");
    await page.getByText(/Take it for a spin/).click();
    const netflix = page.getByRole("button", { name: /Netflix.*Edit/ });
    const spotify = page.getByRole("button", { name: /Spotify.*Edit/ });
    await spotify.press("Enter");
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(spotify).toBeFocused();
    await netflix.press("Enter");
    await page.getByLabel(/Monthly price/).fill("19");
    await page.getByLabel("Price effective date").fill("2026-12-01");
    await page.getByLabel("Confirm historical correction").check();
    await page.getByText("Save changes").click();
    await expect(netflix).toBeFocused();
    await page.getByRole("button", { name: "Insights" }).click();
    await expect(page.locator(".history")).toContainText("$19.00");
    await page.getByRole("button", { name: "Calendar", exact: true }).click();
    await expect(page.locator(".ledger")).toContainText("$19.00");
    page.once("dialog", (d) => d.dismiss());
    await page.getByText(/Start my own list/).click();
    await expect(page.locator(".ledger")).toContainText("$19.00");
    page.once("dialog", (d) => d.accept());
    await page.getByText(/Start my own list/).click();
    await expect(page.locator(".agenda-row")).toHaveCount(1);
    await expect(page.locator(".agenda-row")).toContainText(/Spotify.*\$8.00/);
});
