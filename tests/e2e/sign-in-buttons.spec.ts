import { test, expect } from "@playwright/test";

for (const width of [320, 375, 410, 1280]) {
    test("Sign in is a visible button link at " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({
            colorScheme: width === 320 || width === 410 ? "dark" : "light",
            reducedMotion: "reduce",
        });
        for (const path of ["/", "/app/settings", "/demo"]) {
            await page.goto(path);
            const links = page.getByRole("link", { name: "Sign in", exact: true });
            await expect(links).toHaveCount(path === "/app/settings" ? 2 : 1);
            for (const link of await links.all()) {
                await expect(link).toHaveAttribute("href", /^\/sign-in/);
                await expect(link).toHaveCSS("border-top-width", "2px");
                await expect(link).toHaveCSS("text-decoration-line", "none");
                await expect(link).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
                const box = (await link.boundingBox())!;
                expect(box.height).toBeGreaterThanOrEqual(44);
                expect(box.x).toBeGreaterThanOrEqual(0);
                expect(box.x + box.width).toBeLessThanOrEqual(width);
                await link.click({ trial: true });
            }
        }
        await page.getByRole("link", { name: "Sign in", exact: true }).click();
        await expect(page).toHaveURL(/\/sign-in\?sample=1/);
    });
}
