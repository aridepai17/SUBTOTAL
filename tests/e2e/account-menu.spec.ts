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

test("account menu resets identity and errors when the verified owner changes", async ({
    page,
}) => {
    const first = {
        state: "member",
        owner: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        name: "Alex River",
        email: "alex@example.org",
        photo: "https://img.clerk.com/alex",
    };
    const second = {
        state: "member",
        owner: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        name: "Sam Lake",
        email: "sam@example.org",
        photo: "https://img.clerk.com/sam",
    };
    let identity = first;
    const exitOwners: string[] = [];
    await page.route("**/auth/session", (route) => {
        if (route.request().method() === "POST") {
            exitOwners.push(route.request().postDataJSON().owner);
            return route.fulfill({ status: 503, json: { error: "retry" } });
        }
        return route.fulfill({ json: identity });
    });
    await page.route("https://img.clerk.com/*", (route) =>
        route.fulfill({
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34"><rect width="34" height="34"/></svg>',
        }),
    );
    await page.goto("/");
    const oldTrigger = page.getByRole("button", { name: "Account menu for Alex River" });
    await expect(oldTrigger.locator("img")).toHaveAttribute("src", first.photo);
    await expect(oldTrigger.locator("img")).toHaveJSProperty("naturalWidth", 34);
    await oldTrigger.click();
    const menu = page.getByRole("menu");
    await expect(menu).toContainText(first.name);
    await expect(menu).toContainText(first.email);
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(menu.getByRole("alert")).toHaveText("Couldn’t sign out. Please retry.");
    expect(exitOwners).toEqual([first.owner]);

    identity = second;
    await page.evaluate(() => window.dispatchEvent(new Event("subtotal-session")));

    const newTrigger = page.getByRole("button", { name: "Account menu for Sam Lake" });
    await expect(newTrigger).toBeVisible();
    await expect(oldTrigger).toHaveCount(0);
    await expect(menu).toHaveCount(0);
    await expect(newTrigger.locator("img")).toHaveAttribute("src", second.photo);
    await expect(newTrigger.locator("img")).toHaveJSProperty("naturalWidth", 34);
    await expect(page.locator(`img[src="${first.photo}"]`)).toHaveCount(0);
    await newTrigger.click();
    await expect(menu).toContainText(second.name);
    await expect(menu).toContainText(second.email);
    await expect(page.getByText(first.name, { exact: true })).toHaveCount(0);
    await expect(page.getByText(first.email, { exact: true })).toHaveCount(0);
    await expect(menu.getByRole("alert")).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: "Sign out" })).toBeEnabled();
    await menu.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(menu.getByRole("alert")).toBeVisible();
    expect(exitOwners).toEqual([first.owner, second.owner]);
});
