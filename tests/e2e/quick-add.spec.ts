import { test, expect } from "@playwright/test";

test("header Add rejects zero and saves a monthly plan", async ({ page }) => {
    await page.goto("/app/subscriptions");
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Cloud");
    await page.getByText("Continue with custom service").click();
    const price = page.getByLabel(/Monthly price/);
    await price.fill("0");
    await page.getByText("Save subscription").click();
    await expect(page.getByText(/positive amount/)).toBeVisible();
    await price.fill("2.99");
    await page.getByText("Save subscription").click();
    await expect(page.getByRole("link", { name: /Cloud/ })).toBeVisible();
});

for (const source of ["header", "day"]) {
    test(
        source + " protects edits and keeps failed saves exportable",
        async ({ page }) => {
            await page.goto("/app?month=2026-12");
            await page.locator("#date-2026-12-12").waitFor();
            if (source === "header")
                await page.getByRole("button", { name: "Add subscription" }).click();
            else {
                await page.locator("#date-2026-12-12").click();
                await page.getByText("Add on this date").click();
            }
            const service = page.getByLabel("Service", { exact: true });
            const backdrop = page.locator(".ui-shade");
            async function resumeEditing() {
                const confirm = page.getByRole("alertdialog");
                await confirm.getByRole("button", { name: "Keep editing" }).click();
                await expect(confirm).toHaveCount(0);
                await expect(backdrop).toHaveCount(1);
                await expect(service).toHaveValue("Music");
            }
            await service.fill("Music");
            await page.keyboard.press("Escape");
            await resumeEditing();
            await backdrop.click({ position: { x: 5, y: 5 } });
            await resumeEditing();
            await page.getByText("Continue with custom service").click();
            await page.getByLabel(/Monthly price/).fill("7.99");
            await page.evaluate(() => {
                Object.defineProperty(indexedDB, "open", {
                    configurable: true,
                    value: () => {
                        const request = {
                            error: new DOMException("Blocked", "SecurityError"),
                            onerror: () => {},
                        };
                        window.addEventListener("reject-save", () => request.onerror(), {
                            once: true,
                        });
                        return request;
                    },
                });
            });
            await page.getByText("Save subscription").click();
            await expect(service).toBeDisabled();
            await page.keyboard.press("Escape");
            await page.getByRole("button", { name: "Close", exact: true }).click();
            await backdrop.click({ position: { x: 5, y: 5 } });
            await expect(service).toBeVisible();
            await expect(page.getByRole("alertdialog")).toHaveCount(0);
            await page.evaluate(() => window.dispatchEvent(new Event("reject-save")));
            await expect(page.getByText("Export draft")).toBeVisible();
            await expect(service).toHaveValue("Music");
            if (source === "header") {
                await page.evaluate(() => Reflect.deleteProperty(indexedDB, "open"));
                await expect(page.getByLabel(/Monthly price/)).toHaveValue("7.99");
                await page.getByText("Save subscription").click();
                await expect(page.getByText("Music added.")).toBeVisible();
                return;
            }
            await page.getByRole("button", { name: "Close", exact: true }).click();
            await page.getByRole("button", { name: "Discard", exact: true }).click();
            await expect(service).toHaveCount(0);
        },
    );
}
