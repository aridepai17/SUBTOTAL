import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
    await page.goto("/ui");
    await expect(page.locator("html")).toHaveAttribute("data-theme", /^(light|dark)$/);
});
test("keyboard only dirty close, resume and discard", async ({ page }) => {
    await page.keyboard.press("Tab");
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    const edit = page.getByRole("button", { name: "Edit example" });
    await expect(edit).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Service")).toBeFocused();
    await page.keyboard.type("X");
    await page.keyboard.press("Escape");
    await expect(page.getByText("Keep editing")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Service")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Keep editing")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(edit).toBeFocused();
    await expect(page.getByText("Spotify", { exact: true })).toBeVisible();
});
test("phone sheet guards Back and supports save and Undo", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 600 });
    await page.getByText("Edit example").click();
    await page.getByLabel("Service").fill("Music");
    await page.goBack();
    await page.getByText("Keep editing").click();
    await expect(page.getByLabel("Service")).toHaveValue("Music");
    await page.getByLabel("Amount").fill("11.");
    await page.getByText("Save changes").click();
    await expect(page.getByRole("alert")).toBeVisible();
    await page.getByLabel("Amount").fill("12.50");
    await page.getByText("Save changes").click();
    await expect(page.getByText("Saving…")).toBeDisabled();
    await expect(page.getByText("Music", { exact: true })).toBeVisible();
    await page.getByText("Undo").click();
    await expect(page.getByText("Spotify", { exact: true })).toBeVisible();
});
test("menu changes preview state and retry restores it", async ({ page }) => {
    await page.getByText("Preview state").click();
    await page.getByRole("menuitem", { name: "Error" }).click();
    await page.getByText("Try again").click();
    await expect(page.getByText("Edit example")).toBeVisible();
});

for (const action of ["Cancel", "Save changes"]) {
    test("Forward reopens the editor after " + action, async ({ page }) => {
        await page.getByText("Edit example").click();
        const service = page.getByLabel("Service");
        if (action !== "Cancel") await service.fill("Saved plan");
        await page.getByRole("button", { name: action, exact: true }).click();
        await expect(service).toHaveCount(0);
        await expect
            .poll(() => page.evaluate(() => history.state?.subtotalDialog))
            .toBeFalsy();
        await page.goForward();
        await expect(service).toHaveValue(action === "Cancel" ? "Spotify" : "Saved plan");
        await page.goBack();
        await expect(service).toHaveCount(0);
        await expect
            .poll(() => page.evaluate(() => history.state?.subtotalDialog))
            .toBeFalsy();
    });
}

test("phone validation focuses the first remaining error", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 560 });
    await page.getByText("Edit example").click();
    const name = page.getByLabel("Service");
    const amount = page.getByLabel("Amount");
    await name.clear();
    await amount.clear();
    await page.getByText("Save changes").click();
    await expect(name).toBeFocused();
    await expect(name).toBeInViewport();
    await name.fill("Music");
    await page.getByText("Save changes").click();
    await expect(amount).toBeFocused();
    await expect(amount).toBeInViewport();
});
