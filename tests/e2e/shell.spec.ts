import { test, expect } from "@playwright/test";

test("guest navigation persists through Back, theme changes and guest entry", async ({
    page,
}) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Open the app/ }).click();
    await expect(page.locator("h1")).toHaveText("Calendar");
    const nav = page.getByRole("navigation");
    await nav.getByText("Insights").click();
    await expect(page.locator("h1")).toHaveText("Insights");
    await expect(page.locator("h1")).toBeFocused();
    await expect(nav.locator("[aria-current]")).toHaveText("Insights");
    await nav.getByText("Settings").click();
    await expect(
        page.getByRole("heading", { name: "Guest workspace", exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("Insights");
    await page.getByRole("link", { name: "Subtotal home" }).click();
    await expect(page.locator("h1")).toHaveText("Calendar");
    await page.getByRole("button", { name: /Theme:/ }).click();
    await expect(page.locator(".workspace")).toHaveCSS(
        "background-color",
        "rgb(0, 0, 0)",
    );
    await page.getByText("Sign in").click();
    await page.getByText("Continue as guest").click();
    await expect(page.locator("h1")).toHaveText("Calendar");
});

test("guest Settings respects the bottom inset at compact widths", async ({ page }) => {
    await page.goto("/app/settings");
    await expect(
        page.getByRole("heading", { name: "Guest workspace", exact: true }),
    ).toBeVisible();
    await page.addStyleTag({ content: ".workspace{--safe:34px}" });
    for (const width of [320, 375, 399, 400, 767, 768, 851, 1024, 1280]) {
        await page.setViewportSize({ width, height: 500 });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const bounds = await page.evaluate(() => {
            const rect = (s: string) =>
                document.querySelector(s)!.getBoundingClientRect();
            return {
                width: document.documentElement.scrollWidth,
                nav: rect(".shell-nav").top,
                add: rect(".shell-add").toJSON(),
                settings: rect(".shell-nav a:last-child").right,
                content: rect("dl").bottom,
            };
        });
        expect(bounds.width).toBeLessThanOrEqual(width);
        if (width < 1024) {
            expect(bounds.nav).toBe(396);
            if (width < 768) {
                expect(bounds.add.top).toBeGreaterThanOrEqual(bounds.nav);
                expect(bounds.add.bottom).toBeLessThanOrEqual(500 - 34);
                expect(bounds.add.left).toBeGreaterThan(bounds.settings);
                expect(bounds.add.width).toBeGreaterThanOrEqual(44);
                expect(bounds.add.height).toBeGreaterThanOrEqual(44);
            } else expect(bounds.add.bottom).toBeLessThan(bounds.nav);
            expect(bounds.content).toBeLessThan(bounds.nav);
        } else expect(bounds.nav).toBeLessThan(75);
    }
    await page.setViewportSize({ width: 375, height: 600 });
    const add = page.getByRole("button", { name: "Add subscription" });
    await add.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(add).toBeFocused();
});

test("unknown routes and unavailable plans offer safe exits", async ({ page }) => {
    await page.goto("/app/unknown/route");
    await expect(page.locator("h1")).toHaveText("Page unavailable");
    await page.getByText("Go to Calendar").click();
    await expect(page.locator("h1")).toHaveText("Calendar");
    await page.goto("/app/subscriptions/not-a-plan");
    await expect(page.getByRole("navigation").locator("[aria-current]")).toHaveText(
        "Subscriptions",
    );
    await page.getByText("All subscriptions").click();
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
});

test("blocked storage offers recovery and a fresh read on retry", async ({ page }) => {
    await page.addInitScript(() => {
        const storage = window.indexedDB;
        window.addEventListener(
            "restore-access",
            () =>
                Object.defineProperty(window, "indexedDB", {
                    configurable: true,
                    value: storage,
                }),
            { once: true },
        );
        Object.defineProperty(window, "indexedDB", {
            configurable: true,
            get() {
                throw new DOMException("Blocked", "SecurityError");
            },
        });
    });
    await page.goto("/app/insights");
    await page.getByText("Export recovery file").click();
    await expect(page.getByText(/No readable copy/)).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("restore-access")));
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("No spending history yet")).toBeVisible();
});
