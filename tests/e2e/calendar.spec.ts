import { test, expect } from "@playwright/test";

test("sample crosses years by button and keyboard and stays isolated", async ({
    page,
}) => {
    await page.goto("/app?month=invalid");
    await page.getByText("Load sample data").click();
    await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
    await page.getByLabel("Next month").click();
    await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();
    await page.getByLabel("Previous month").click();
    await page.locator("#date-2026-12-31").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#date-2027-01-01")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toContainText("January 8, 2027");
    await page.keyboard.press("Escape");
    await expect(page.locator("#date-2027-01-08")).toBeFocused();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.locator("#date-2026-12-27")).toBeFocused();
    await page.getByText("Return to my calendar").click();
    await expect(page.getByText("Your calendar is clear")).toBeVisible();
});

test("save a monthly guest plan from an empty date and return from detail", async ({
    page,
}) => {
    await page.goto("/app?month=2026-12");
    const cell = page.locator("#date-2026-12-31");
    await cell.click();
    await page.getByText("Add on this date").click();
    await page.getByLabel("Service", { exact: true }).fill("Music");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("14.99");
    await page.getByText("Save subscription").click();
    await expect(cell).toHaveAccessibleName(/1 charge, \$14.99/);
    await page.reload();
    await cell.click();
    await page.getByRole("link", { name: /Music/ }).click();
    await expect(page.locator("h1")).toHaveText("Music");
    await page.goBack();
    await expect(cell).toBeFocused();
    await page.getByLabel("Next month").click();
    await expect(page.locator("#date-2027-01-31")).toHaveAccessibleName(
        /1 charge, \$14.99/,
    );
});
