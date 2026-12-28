import { test, expect } from "@playwright/test";
test("the agenda splits December and keeps upcoming tied to the sample clock", async ({
    page,
}) => {
    await page.goto("/app?sample=1");
    const summary = page.locator(".agenda-summary");
    const note = summary.getByText(/estimated from your schedule/);
    await expect(note).toBeVisible();
    await expect(summary).toContainText("$45.47");
    await expect(summary).toContainText("Paid so far$42.48");
    await expect(summary).toContainText("Still to come$2.99");
    await expect(page.getByText(/trial ends in 6 days/)).toBeVisible();
    await page.getByLabel("Previous month").click();
    await expect(summary).not.toContainText("Still to come");
    await expect(note).toBeVisible();
    await page.getByRole("button", { name: "Next 30 days" }).click();
    await expect(note).toHaveCount(0);
    await expect(summary).toContainText("$214.46");
    await expect(summary).toContainText("6 charges");
    const rows = page.locator(".agenda-row");
    await expect(rows).toHaveText([
        /iCloud\+/,
        /Duolingo Max.*Trial conversion/,
        /Netflix/,
        /Amazon Prime/,
        /Spotify/,
        /Figma/,
    ]);
    await page.getByRole("button", { name: "Month", exact: true }).click();
    await expect(page.getByRole("heading", { name: "November 2026" })).toBeVisible();
    await page.getByText("Next 30 days").click();
    await page.getByRole("button", { name: /Show Duolingo Max/ }).click();
    await expect(page.locator("#date-2027-01-02")).toBeFocused();
    await expect(summary).not.toContainText("Paid so far");
    await expect(note).toHaveCount(0);
});
test("compact summary precedes the grid and Back restores the selected row", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/app?sample=1&view=upcoming");
    const row = page.locator(".agenda-row a").nth(1);
    await expect(row).toContainText("Duolingo Max");
    expect(
        await page.evaluate(() => {
            const top = (css: string) =>
                document.querySelector(css)!.getBoundingClientRect().top;
            return (
                top(".agenda-summary") < top(".cal-board") &&
                top(".cal-board") < top(".agenda-list") &&
                document.documentElement.scrollWidth <= 375
            );
        }),
    ).toBe(true);
    await row.click();
    await expect(page.locator("h1")).toHaveText("Duolingo Max");
    await expect(page.getByText(/First charge on 2027-01-02/)).toBeVisible();
    const add = page.getByRole("button", { name: "Add subscription" });
    await add.click();
    await expect(page.getByText("Return to your calendar to add plans.")).toBeVisible();
    await page.keyboard.press("Escape");
    // Finish the dialog focus return before the router restores the row.
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(add).toBeFocused();
    await page.goBack();
    await expect(row).toBeFocused();
    await page.getByRole("link", { name: "Review Duolingo Max" }).click();
    await expect(page.locator("h1")).toHaveText("Duolingo Max");
});
test("empty guest hides zero summaries and preserves a read-only sample boundary", async ({
    page,
}) => {
    await page.goto("/app");
    await expect(page.getByText("Your calendar is clear")).toBeVisible();
    await expect(page.locator(".agenda-summary,.agenda-list,.trial-banner")).toHaveCount(
        0,
    );
    await page.getByText("Add your first subscription").click();
    await expect(page.getByLabel("Service", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto("/app?month=2026-06&sample=1");
    await page.getByText(/Next charge/).click();
    await expect(page.locator("#date-2026-07-12")).toBeFocused();
});

test("Tab follows the compact summary, grid and charge list", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 720 });
    await page.goto("/app?sample=1");
    // Screen restores initial focus on an animation frame. Wait for it
    // before starting the keyboard sequence from the page heading.
    await expect(page.getByRole("heading", { name: "Calendar", level: 1 })).toBeFocused();
    await page.keyboard.press("Tab");
    const returnButton = page.getByRole("button", { name: "Return to my calendar" });
    await expect(returnButton).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Review Duolingo Max" })).toBeFocused();
    for (const name of [
        "Month",
        "Next 30 days",
        "Today",
        "Previous month",
        "Next month",
    ]) {
        await page.keyboard.press("Tab");
        await expect(page.getByRole("button", { name, exact: true })).toBeFocused();
    }
    await page.keyboard.press("Tab");
    await expect(page.locator(".cal-days [aria-current=date]")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator(".agenda-date").first()).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 850 });
    // Measure the resized layout in one frame. Scroll anchoring and
    // subpixel rounding can vary across browsers and device scales.
    const layout = await page.locator(".cal-layout").evaluate((root) => {
        const rect = (selector: string) =>
            root.querySelector(selector)!.getBoundingClientRect();
        const board = rect(".cal-board");
        const top = rect(".agenda-top");
        const list = rect(".agenda-list");
        return {
            columnGap: top.left - board.right,
            topOffset: Math.abs(top.top - board.top),
            listOffset: Math.abs(list.top - top.bottom),
        };
    });
    expect(layout.columnGap).toBeGreaterThan(0);
    expect(layout.topOffset).toBeLessThanOrEqual(1);
    expect(layout.listOffset).toBeLessThanOrEqual(1);
});
