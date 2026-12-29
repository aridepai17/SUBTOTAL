import { test, expect } from "@playwright/test";
import { checkWidth, heights } from "../visual/frames";

test("T01 · browsing July and returning to Today reconciles the sample", async ({
    page,
}) => {
    await page.goto("/");
    await expect(
        page.locator(".sticker").filter({ hasText: "Sample data" }).first(),
    ).toBeVisible();
    await page.locator("#date-2026-12-31").click();
    await expect(page.locator(".ledger .charge[aria-pressed=true]")).toContainText(
        "iCloud+",
    );
    for (let i = 0; i < 5; i++) await page.getByLabel("Previous month").click();
    await expect(page.locator(".cal-toolbar")).toContainText("July 2026");
    await expect(page.locator(".ledger .charge")).toHaveCount(3);
    await expect(page.locator(".bill strong")).toHaveText("$29.47");
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.locator(".cal-toolbar")).toContainText("December 2026");
    await expect(page.locator(".bill strong")).toHaveText("$45.47");
    await expect(page.locator(".ledger .charge")).toHaveCount(4);
    expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});

for (const width of [375, 455, 851, 1280]) {
    for (const colorScheme of ["light", "dark"] as const) {
        test(`T03 · first subscription across screens at ${width} in ${colorScheme}`, async ({
            page,
        }, info) => {
            test.setTimeout(120000);
            await page.clock.setFixedTime(new Date("2026-12-28T12:00:00Z"));
            await page.setViewportSize({ width, height: heights[width] });
            await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
            async function capture(name: string) {
                await checkWidth(page);
                if (process.env.SUBTOTAL_CAPTURE === "1")
                    await page.screenshot({
                        path: info.outputPath(`${width}-${colorScheme}-${name}.png`),
                        animations: "disabled",
                    });
            }
            if (process.env.SUBTOTAL_CAPTURE === "1") {
                for (const [route, selector, name] of [
                    ["/", ".ledger", "landing"],
                    ["/sign-in", "input[type=email]", "sign-in"],
                    ["/app/subscriptions", ".sub-line, main h1", "list-empty"],
                    ["/app/insights", "main a[href='/demo']", "insights-empty"],
                ]) {
                    await page.goto(route);
                    if (name === "list-empty")
                        await expect(
                            page.getByText("No subscriptions yet"),
                        ).toBeVisible();
                    await expect(page.locator(selector).first()).toBeVisible();
                    await capture(name);
                }
            }
            await page.goto("/app");
            await expect(page.getByText("Your calendar is clear")).toBeVisible();
            await capture("calendar-empty");
            const cell = page.locator("#date-2026-12-28");
            await cell.click();
            await page.getByText("Add on this date").click();
            await page.getByLabel("Service", { exact: true }).fill("Release music");
            await page.getByText("Continue with custom service").click();
            await page.getByLabel(/Monthly price/).fill("11.99");
            await capture("editor");
            await page.getByText("Save subscription").click();
            await expect(cell).toHaveAccessibleName(/1 charge, \$11.99/);
            await capture("calendar");
            await cell.click();
            await expect(page.getByRole("dialog")).toContainText("Release music");
            await capture("day");
            await page.keyboard.press("Escape");
            await page.goto("/app/subscriptions");
            const row = page.locator(".sub-line a");
            await expect(row).toHaveCount(1);
            await expect(row).toContainText("Release music");
            await capture("subscriptions");
            await row.click();
            await expect(page.locator(".plan-detail")).toBeVisible();
            await capture("detail");
            await page.goto("/app/settings");
            await expect(
                page.getByText("1 subscription", { exact: true }),
            ).toBeAttached();
            await capture("settings");
            await page.goto("/app/insights");
            await expect(page.getByText("More history needed")).toBeVisible();
            await capture("insights");
            await page.locator("main").getByText("Add subscription").click();
            await expect(page.getByLabel("Service", { exact: true })).toBeVisible();
        });
    }
}
