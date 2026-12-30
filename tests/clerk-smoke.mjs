// Run against a local Clerk build. Anonymous checks never submit credentials.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const site = new URL(process.argv[2] ?? "http://localhost:3000");
assert.equal(site.hostname, "localhost");
const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});
try {
    for (const [width, colorScheme, path, title] of [
        [1280, "light", "/sign-in", "Sign in"],
        [1280, "dark", "/sign-up", "Create account"],
        [375, "dark", "/sign-in", "Sign in"],
        [320, "light", "/sign-up", "Create account"],
    ]) {
        const page = await browser.newPage({
            colorScheme,
            viewport: { width, height: 840 },
        });
        const response = await page.goto(
            site.origin + path + "?next=https://example.org",
            {
                waitUntil: "domcontentloaded",
            },
        );
        assert.equal(response.status(), 200);
        await page.getByRole("heading", { name: title, exact: true }).waitFor();
        const switcher = page.locator(".sign-switch a");
        assert.equal(
            await switcher.getAttribute("href"),
            (path === "/sign-in" ? "/sign-up" : "/sign-in") + "?next=%2Fapp",
        );
        await page.evaluate(() => document.fonts.ready);
        assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth),
            width,
        );
        assert.equal(
            await page
                .locator(".sign")
                .evaluate(
                    (el) => getComputedStyle(el).backgroundColor === "rgb(0, 0, 0)",
                ),
            colorScheme === "dark",
        );
        const state = await page.evaluate(async () =>
            (await fetch("/auth/session")).json(),
        );
        assert.equal(state.state, "guest");
        if (!process.argv.includes("--layout-only")) {
            await page.waitForSelector("button.google:enabled", { timeout: 15000 });
            await page.getByText("Continue with email").click();
            await page.getByText("Enter a valid email address.").waitFor();
        }
        await page.close();
        console.log("PASS", path, width, colorScheme);
    }
} finally {
    await browser.close();
}
