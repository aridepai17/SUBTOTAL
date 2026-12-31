import { expect, test } from "@playwright/test";
import { checkWidth } from "../visual/frames";

test.beforeEach(async ({ request }) => {
    const health = await request.get("/api/health", { maxRedirects: 0 });
    expect(health.status()).toBe(200);
    expect(await health.json()).toEqual({ service: "subtotal", status: "ok" });
    const session = await request.get("/auth/session", { maxRedirects: 0 });
    expect(session.status()).toBe(200);
    expect((await session.json()).state).toBe("guest");
});

test("landing, demo calendar and Insights work without signing in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
        "Catch every charge",
    );
    await checkWidth(page);
    await page.getByRole("link", { name: /Take it for a spin/ }).click();
    await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
    await page.getByLabel("Next month").click();
    await expect(page.getByRole("heading", { name: "January 2027" })).toBeVisible();
    await checkWidth(page);
    await page.getByRole("button", { name: "Insights", exact: true }).click();
    await page.getByRole("button", { name: "12 months" }).click();
    await expect(page.getByText("January 2026 – December 2026")).toBeVisible();
    await checkWidth(page);
});

test("guest validation, persistence, navigation and annual rate agree", async ({
    page,
}) => {
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add your first plan" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Subtotal QA");
    await page.getByText("Continue with custom service").click();
    const price = page.getByLabel(/Monthly price/);
    const save = page.getByRole("button", { name: "Save subscription" });
    await price.fill("0");
    await save.click();
    await expect(page.getByText(/positive amount/)).toBeVisible();
    await price.fill("2.99");
    await checkWidth(page);
    await save.click();
    const row = page.getByRole("link", { name: /Subtotal QA/ });
    await expect(row).toBeVisible();
    await page.reload();
    await expect(row).toContainText("$2.99");
    await checkWidth(page);
    await row.click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Subtotal QA");
    await expect(page.locator("main")).toContainText("$35.88");
    await page.goBack();
    await expect(row).toBeFocused();
    for (const [route, title, amount] of [
        ["/app", "Calendar", "$2.99"],
        ["/app/insights", "Insights", "$35.88"],
        ["/app/settings", "Settings", ""],
    ]) {
        await page.goto(route);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
        if (amount) await expect(page.locator("main")).toContainText(amount);
        await checkWidth(page);
    }
});
