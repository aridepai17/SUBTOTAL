import { expect, test } from "@playwright/test";

test("mobile loading, empty list, save and undo keep feedback clear", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 760 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const gate = Promise.withResolvers<void>();
    await page.route("**/auth/session", async (route) => {
        await gate.promise;
        await route.fulfill({ json: { state: "guest" } });
    });
    await page.goto("/app/subscriptions", { waitUntil: "domcontentloaded" });
    try {
        await expect(page.getByText("Loading…", { exact: true })).toBeVisible();
    } finally {
        gate.resolve();
    }
    await expect(page.getByText(/Enter a service, its price/)).toBeVisible();
    await page.getByRole("button", { name: "Add your first plan" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Cloud");
    await page.getByText("Continue with custom service").click();
    await page.getByLabel(/Monthly price/).fill("4.50");
    await page.getByText("Save subscription").click();
    const notice = page.locator(".plan-notice");
    await expect(notice).toContainText("Cloud added.");
    await expect(notice).toHaveCSS("animation-name", "none");
    const bounds = (await notice.boundingBox())!;
    const gap =
        (await page.locator(".shell-nav").boundingBox())!.y - bounds.y - bounds.height;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(44);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(notice).toContainText("Subscription removed.");
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
});
