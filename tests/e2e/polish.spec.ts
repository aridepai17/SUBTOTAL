import { test, expect } from "@playwright/test";
import { checkWidth, heights, onePlan, references } from "../visual/frames";

for (const frame of references) {
    test("reference layout " + frame.file, async ({ page }, info) => {
        const { width, theme, route } = frame;
        await page.setViewportSize({ width, height: heights[width] });
        await page.emulateMedia({
            colorScheme: theme === "light" ? "light" : "dark",
            reducedMotion: "reduce",
        });
        if (width === 851) await onePlan(page);
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        if (route === "/app") await expect(page.locator(".cal-days")).toBeVisible();
        if (frame.file.endsWith("landing-dark.svg")) {
            for (let i = 0; i < 5; i++) await page.getByLabel("Previous month").click();
            await expect(page.locator(".cal-toolbar")).toContainText("July 2026");
        }
        await checkWidth(page);
        if (route.startsWith("/app")) {
            const nav = page.locator(".shell-nav");
            await expect(nav).toHaveCSS("position", width < 1024 ? "fixed" : "static");
            if (width === 851 && route === "/app/subscriptions")
                await expect(page.locator(".sub-line a").first()).toContainText(
                    "Spotify",
                );
        }
        if (process.env.SUBTOTAL_CAPTURE) {
            for (const fullPage of [false, true]) {
                const name = frame.file
                    .split("/")
                    .pop()!
                    .replace(".svg", fullPage ? "-full.png" : ".png");
                await page.screenshot({
                    path: info.outputPath(name),
                    fullPage,
                    animations: "disabled",
                });
            }
        }
    });
}

for (const width of [320, 375, 455, 640, 851, 1280]) {
    test("responsive routes at " + width, async ({ page }) => {
        test.setTimeout(60000);
        await page.setViewportSize({ width, height: heights[width] });
        await page.emulateMedia({ reducedMotion: "reduce" });
        for (const route of [
            "/",
            "/sign-in",
            "/app/settings",
            "/app?sample=1&month=2026-08",
            "/app/subscriptions",
            "/app/insights",
            "/demo",
        ]) {
            await page.goto(route);
            await expect(page.locator("h1").first()).toBeVisible();
            if (route.includes("sample")) {
                const last = page.locator(".agenda-row a").last();
                await expect(last).toBeVisible();
                await expect(page.locator(".cal-days > *")).toHaveCount(42);
                if (width >= 375)
                    expect(
                        (await page.locator(".cal-days button").first().boundingBox())!
                            .width,
                    ).toBeGreaterThanOrEqual(44);
                await last.focus();
                await last.evaluate((e) => e.scrollIntoView({ block: "end" }));
                await expect(last).toBeFocused();
                await expect(last).toBeInViewport({ ratio: 0.99 });
                if (width < 1024)
                    expect(
                        (await last.boundingBox())!.y +
                            (await last.boundingBox())!.height,
                    ).toBeLessThanOrEqual(
                        (await page
                            .locator(width < 768 ? ".shell-add" : ".shell-nav")
                            .boundingBox())!.y,
                    );
            }
            for (const colorScheme of ["light", "dark"] as const) {
                await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
                await checkWidth(page);
            }
        }
    });
}

test("the compact editor keeps the field and save action above a simulated keyboard", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/app/subscriptions");
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    const add = page.getByRole("button", { name: "Add subscription" });
    await add.click();
    await page.getByLabel("Service", { exact: true }).fill("Music");
    await page.getByText("Continue with custom service").click();
    const price = page.getByLabel(/Monthly price/);
    await price.focus();
    await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Object.defineProperty(viewport, "height", { configurable: true, value: 340 });
        viewport.dispatchEvent(new Event("resize"));
    });
    await expect(page.getByRole("button", { name: "Save subscription" })).toBeVisible();
    async function aboveKeyboard(field: typeof price, height: number) {
        await expect(field).toBeFocused();
        // Read all geometry in one browser frame and wait for the viewport
        // listener to finish scrolling, not just for the save bar to move.
        await expect
            .poll(async () => {
                return field.evaluate((element, limit) => {
                    const sheet = element.closest(".ui-editor")!;
                    const bounds = element.getBoundingClientRect();
                    const actions = sheet
                        .querySelector(".plan-actions")!
                        .getBoundingClientRect();
                    const button = sheet
                        .querySelector('button[type="submit"]')!
                        .getBoundingClientRect();
                    return (
                        bounds.top >= 0 &&
                        bounds.bottom <= actions.top &&
                        button.bottom <= limit
                    );
                }, height);
            })
            .toBe(true);
    }
    await aboveKeyboard(price, 340);
    const anchor = page.getByLabel("First known or next charge");
    await anchor.focus();
    await aboveKeyboard(anchor, 340);
    await price.focus();
    await aboveKeyboard(price, 340);
    await page.evaluate(() => {
        const viewport = window.visualViewport!;
        Object.defineProperty(viewport, "height", { configurable: true, value: 300 });
        viewport.dispatchEvent(new Event("resize"));
    });
    await aboveKeyboard(price, 300);
    await checkWidth(page);
});

test("period changes preserve focus and reduced motion suppresses movement", async ({
    page,
}) => {
    await page.goto("/app?sample=1");
    const switcher = page.locator(".agenda-switch");
    const next = switcher.getByRole("button", { name: "Next 30 days" });
    await expect(page.locator("h1")).toBeFocused();
    await next.press("Enter");
    await expect(next).toBeFocused();
    await expect(next).toHaveAttribute("aria-pressed", "true");
    await expect
        .poll(() =>
            switcher.evaluate(
                (el) => getComputedStyle(el, "::before").transitionDuration,
            ),
        )
        .toBe("0.14s");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByLabel("Previous month").click();
    await expect(page.locator(".cal-days")).toHaveCSS("animation-name", "none");
    await expect(switcher.locator("button").first()).toHaveAttribute(
        "aria-pressed",
        "true",
    );
    await page.goto("/");
    const q = page.locator(".question button").last();
    await q.click();
    await expect(q).toHaveAttribute("aria-expanded", "true");
    expect(
        await q
            .locator("span")
            .evaluate((el) => getComputedStyle(el, "::before").transform),
    ).toBe("none");
});

test("long names and large INR charges reflow on list and detail", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await onePlan(page, true);
    await page.goto("/app/subscriptions");
    const row = page.locator(".sub-line a").first();
    await expect(row).toContainText("Subscription".repeat(5));
    await checkWidth(page);
    await row.click();
    await expect(page.locator(".plan-detail")).toBeVisible();
    await checkWidth(page);
    await page.goBack();
    await expect(row).toBeFocused();
});
