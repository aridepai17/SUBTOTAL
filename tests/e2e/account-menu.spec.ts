import { test, expect } from "@playwright/test";

for (const width of [375, 1280]) {
    test(
        "account menu handles keyboard, theme and avatar at " + width,
        async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await page.emulateMedia({ colorScheme: width === 375 ? "dark" : "light" });
            const name = "Alex " + "River".repeat(12);
            await page.route("**/auth/session", (route) =>
                route.fulfill({
                    json: {
                        state: "member",
                        owner: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                        email: "alex@example.org",
                        name,
                        photo: "https://img.clerk.com/avatar",
                    },
                }),
            );
            await page.route("https://img.clerk.com/avatar", (route) =>
                width === 375
                    ? route.abort()
                    : route.fulfill({
                          contentType: "image/svg+xml",
                          body: '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34"><circle cx="17" cy="17" r="17" fill="green"/></svg>',
                      }),
            );
            await page.goto("/");
            const trigger = page.getByRole("button", {
                name: "Account menu for " + name,
            });
            await expect(trigger).toBeVisible();
            if (width === 375) {
                await expect(trigger.locator("img")).toHaveCount(0);
                await expect(trigger.locator(".profile-avatar")).toHaveText("AR");
                await expect(trigger.locator(".profile-name")).toBeHidden();
            } else {
                await expect(trigger.locator("img")).toHaveJSProperty("naturalWidth", 34);
                await expect(trigger.locator(".profile-name")).toBeVisible();
            }
            expect((await trigger.boundingBox())!.width).toBeGreaterThanOrEqual(44);
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBeLessThanOrEqual(width);
            await trigger.press("Enter");
            const menu = page.getByRole("menu");
            await expect(menu).toContainText("alex@example.org");
            await expect(menu).toHaveCSS(
                "background-color",
                width === 375 ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)",
            );
            await expect(
                menu.getByRole("menuitem", { name: "Manage account" }),
            ).toBeFocused();
            await page.keyboard.press("ArrowDown");
            await expect(menu.getByRole("menuitem", { name: "Settings" })).toBeFocused();
            await page.keyboard.press("Escape");
            await expect(trigger).toBeFocused();
        },
    );
}
