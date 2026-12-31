import { expect, test } from "@playwright/test";

const colors = { light: "rgb(140, 255, 152)", dark: "rgb(0, 0, 0)" };

for (const theme of ["dark", "light"] as const) {
    test("restores " + theme + " before hydration", async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme === "dark" ? "light" : "dark" });
        await page.goto("/");
        const initial = theme === "dark" ? "light" : "dark";
        await page
            .getByRole("button", { name: "Theme: " + initial + ". Switch to " + theme })
            .click();
        await expect(page.locator("body")).toHaveCSS("background-color", colors[theme]);
        await page.route("**/*.js*", (route) => route.abort());
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("body")).toHaveCSS("background-color", colors[theme]);
    });
}

test("legacy system resolves to a concrete mode and choices sync across tabs", async ({
    page,
    context,
}) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("subtotal.theme", "system"));
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.getByRole("button", { name: /Theme: dark/ }).click();
    const other = await context.newPage();
    await other.goto("/app/settings");
    await expect(other.locator(".settings .theme-picker")).toHaveText("light");
    await other.locator(".settings .theme-picker").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(other.locator("header .theme-picker")).toHaveAccessibleName(
        "Theme: dark. Switch to light",
    );
    await page.getByRole("button", { name: /Theme: dark/ }).click();
    await expect(other.locator(".settings .theme-picker")).toHaveText("light");
});

test("blocked storage still allows a session choice", async ({ page }) => {
    await page.addInitScript(() =>
        Object.defineProperty(window, "localStorage", {
            get() {
                throw new Error("denied");
            },
        }),
    );
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await page.getByRole("button", { name: /Theme: light/ }).click();
    await expect(page.locator("body")).toHaveCSS("background-color", colors.dark);
});

test("dark mode uses pure black throughout the preview", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    for (const selector of ["html", "body", "header", "footer", ".theme-picker"]) {
        await expect(page.locator(selector)).toHaveCSS("background-color", colors.dark);
    }
    await expect(page.locator("h1 span")).toHaveCSS("color", colors.dark);
});

test("one keyboard button alternates between light and dark", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    const toggle = page.getByRole("button", { name: /Theme:/ });
    await toggle.focus();
    for (const [key, mode] of [
        ["Space", "dark"],
        ["Enter", "light"],
        ["Space", "dark"],
    ]) {
        await page.keyboard.press(key);
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        await expect(toggle).toBeFocused();
    }
});
