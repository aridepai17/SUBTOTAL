import { test, expect } from "@playwright/test";

test("header Add rejects zero and saves a monthly plan", async ({ page }) => {
    await page.goto("/app/subscriptions");
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByLabel("Service", { exact: true }).fill("Cloud");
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
            await service.fill("Music");
            await page.keyboard.press("Escape");
            await page.getByText("Keep editing").click();
            await expect(service).toHaveValue("Music");
            await page.mouse.click(5, 5);
            await page.getByText("Keep editing").click();
            await page.getByLabel(/Monthly price/).fill("7.99");
            await page.evaluate(() => {
                Object.defineProperty(indexedDB, "open", {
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
            await page.mouse.click(5, 5);
            await expect(service).toBeVisible();
            await expect(page.getByRole("alertdialog")).toHaveCount(0);
            await page.evaluate(() => window.dispatchEvent(new Event("reject-save")));
            await expect(page.getByText("Export draft")).toBeVisible();
            await expect(service).toHaveValue("Music");
            await page.getByRole("button", { name: "Close", exact: true }).click();
            await page.getByRole("button", { name: "Discard", exact: true }).click();
            await expect(service).toHaveCount(0);
        },
    );
}
