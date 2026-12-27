import { expect, test } from "@playwright/test";

const colors = { light: "rgb(140, 255, 152)", dark: "rgb(0, 0, 0)" };

for (const theme of ["dark", "light"] as const) {
    test("restores " + theme + " before hydration", async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme === "dark" ? "light" : "dark" });
        await page.goto("/");
        await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
        await page.getByRole("button", { name: /Theme: system/ }).click();
        if (theme === "dark")
            await page.getByRole("button", { name: /Theme: light/ }).click();
        await expect(page.locator("body")).toHaveCSS("background-color", colors[theme]);
        await page.route("**/*.js*", (route) => route.abort());
        await page.reload();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("body")).toHaveCSS("background-color", colors[theme]);
    });
}

test("system follows OS and explicit choices sync across tabs", async ({
    page,
    context,
}) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("body")).toHaveCSS("background-color", colors.dark);
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.locator("html")).toHaveAttribute("data-theme", "system");
    await other.getByRole("button", { name: /Theme: system/ }).click();
    await expect(page.getByRole("button", { name: /Theme: light/ })).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("background-color", colors.light);
    await page.reload();
    await expect(page.getByRole("button", { name: /Theme: light/ })).toBeVisible();
    await page.getByRole("button", { name: /Theme: light/ }).click();
    await page.getByRole("button", { name: /Theme: dark/ }).click();
    await expect(other.locator("html")).toHaveAttribute("data-theme", "system");
    await expect(page.locator("body")).toHaveCSS("background-color", colors.dark);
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
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await page.getByRole("button", { name: /Theme: system/ }).click();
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

test("one keyboard button cycles all three modes", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "system");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    const toggle = page.getByRole("button", { name: /Theme:/ });
    await toggle.focus();
    for (const [key, mode] of [
        ["Space", "light"],
        ["Enter", "dark"],
        ["Space", "system"],
    ]) {
        await page.keyboard.press(key);
        await expect(page.locator("html")).toHaveAttribute("data-theme", mode);
        await expect(toggle).toBeFocused();
    }
});
