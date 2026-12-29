import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { single } from "../../src/fixtures/samples";
import { backup } from "../../src/lib/backup";
const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
async function download(page: Page) {
    const pending = page.waitForEvent("download");
    await button(page, "Download .ics").click();
    const file = await pending;
    expect(file.suggestedFilename()).toMatch(/\.ics$/);
    const raw = await readFile(await file.path(), "utf8");
    await expect(page.getByText(/Download requested/)).toBeVisible();
    return raw.replace(/\r\n /g, "");
}
test("empty guest disables export and Escape restores focus", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 710 });
    await page.goto("/app");
    const open = button(page, "Add to calendar");
    await open.click();
    await expect(button(page, "Download .ics")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(open).toBeFocused();
});
test("compact sample exports a subset without creating guest storage", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 710 });
    await page.goto("/");
    const open = button(page, "Add to calendar");
    await open.press("Enter");
    await expect(page.getByText(/6 events/)).toBeVisible();
    await button(page, "Select none").click();
    await expect(button(page, "Download .ics")).toBeDisabled();
    await page.getByRole("checkbox", { name: "Duolingo Max" }).check();
    await page.getByLabel("Export period").selectOption("year");
    await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
    await page.getByLabel("Reminder for this file").selectOption("7");
    await expect(page.getByText(/in the past/)).toBeVisible();
    const text = await download(page);
    expect(text).toContain("[Sample] Duolingo Max trial ends");
    expect(text).not.toContain("Netflix");
    expect(text).toContain("TRIGGER:-P7D");
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(open).toBeFocused();
    expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});
test("Settings, Calendar and sample files share the lead and isolate plans", async ({
    page,
}) => {
    await page.clock.setFixedTime(new Date("2027-01-31T10:00:00Z"));
    await page.goto("/app/settings");
    const file = backup(
        { ...single.workspace, context: { kind: "guest" } },
        "2027-01-31T10:00:00Z",
    );
    const plan = file.plans[0];
    plan.name = "My private service";
    plan.notes = "Do not share";
    plan.paymentNickname = "Bank card";
    plan.schedules[0].anchor = "2027-01-31";
    await page.locator("#import input[type=file]").setInputFiles({
        name: "guest.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(file)),
    });
    await button(page, "Merge backup").click();
    await expect(page.getByText("Backup imported.")).toBeVisible();
    await page.getByLabel("Reminder lead").selectOption("3");
    await expect(page.getByText("Saved in this browser.")).toBeVisible();
    for (const path of [
        "/app/settings",
        "/app?view=upcoming",
        "/app?sample=1",
        "/",
        "/demo",
    ]) {
        await page.goto(path);
        if (path === "/")
            await expect(page.locator("[data-reminder]")).toContainText("3 days");
        await button(page, "Add to calendar").click();
        await expect(page.getByLabel("Reminder for this file")).toHaveValue("3");
        const text = await download(page);
        expect(text).toContain("TRIGGER:-P3D");
        expect(text).not.toMatch(/Do not share|Bank card/);
        if (path === "/app/settings" || path === "/app?view=upcoming") {
            expect(text).toContain("My private service");
            expect(text).toContain("DTSTART;VALUE=DATE:20270228");
            expect(text).not.toContain("[Sample]");
        } else {
            expect(text).toContain("[Sample]");
            expect(text).not.toContain("My private service");
        }
    }
});
