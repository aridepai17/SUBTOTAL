import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { demo } from "../../src/fixtures/samples";
import { backup } from "../../src/lib/backup";

const file = backup(
    { ...demo.workspace, context: { kind: "guest" } },
    "2026-12-29T00:00:00.000Z",
);
const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
async function choose(page: Page, data: unknown) {
    await page.locator("#import input[type=file]").setInputFiles({
        name: "test.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(data)),
    });
}
async function download(page: Page) {
    const pending = page.waitForEvent("download");
    await button(page, "Export JSON").click();
    return JSON.parse(
        await readFile(await (await pending).path(), "utf8"),
    ) as typeof file;
}
async function snapshot(page: Page) {
    return page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
            const r = indexedDB.open("subtotal-guest");
            r.onsuccess = () => resolve(r.result);
        });
        const tx = db.transaction(["snapshots", "operations"]);
        const read = tx.objectStore("snapshots").get("guest"),
            count = tx.objectStore("operations").count();
        await new Promise<void>((resolve) => {
            tx.oncomplete = () => resolve();
        });
        db.close();
        return { data: read.result, receipts: count.result };
    });
}
test("replace round-trips history, repeat skips writes and clear supports undo", async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto("/app");
    await page.getByRole("link", { name: "Import backup" }).click();
    await choose(page, file);
    await expect(page.getByText(/6 new · 0 identical/)).toBeVisible();
    await button(page, "Replace list").click();
    await button(page, "Keep current list").click();
    await expect(page.locator("#export strong")).toHaveText("0 subscriptions");
    await button(page, "Replace list").click();
    await button(page, "Confirm replacement").click();
    await expect(page.locator("#export strong")).toHaveText("6 subscriptions");
    await page.reload();
    const saved = await download(page);
    expect({ ...saved, exportedAt: file.exportedAt }).toEqual(
        JSON.parse(JSON.stringify(file)),
    );
    const before = await snapshot(page);
    await choose(page, saved);
    await expect(page.getByText(/0 new · 6 identical/)).toBeVisible();
    await expect(button(page, "Merge backup")).toBeDisabled();
    await button(page, "Cancel import").click();
    expect(await snapshot(page)).toEqual(before);
    await button(page, "Clear list").click();
    await button(page, "Confirm clear").click();
    await expect(page.locator("#export strong")).toHaveText("0 subscriptions");
    await button(page, "Undo clear").click();
    await expect(page.locator("#export strong")).toHaveText("6 subscriptions");
    expect((await download(page)).plans).toEqual(saved.plans);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
});
test("corruption and failed writes preserve the whole snapshot and receipt log", async ({
    page,
}) => {
    await page.goto("/app/settings");
    await expect(page.locator("#export strong")).toBeVisible();
    const before = await snapshot(page);
    await choose(page, {
        ...file,
        plans: [...file.plans, { ...file.plans[0], prices: [] }],
    });
    await expect(page.locator("#import").getByRole("alert")).toContainText("1 invalid");
    expect(await snapshot(page)).toEqual(before);
    await choose(page, file);
    await page.evaluate(() => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (...args) {
            if (this.name === "operations")
                throw new DOMException("Full", "QuotaExceededError");
            return add.apply(this, args);
        };
    });
    await button(page, "Merge backup").click();
    await expect(page.locator("#import").getByRole("alert")).toContainText("unchanged");
    expect(await snapshot(page)).toEqual(before);
});
test("a second tab invalidates approval and a currency mismatch blocks merge", async ({
    page,
    context,
}) => {
    await page.goto("/app/settings");
    await choose(page, file);
    await button(page, "Replace list").click();
    const other = await context.newPage();
    await other.goto("/app/settings");
    await other.getByLabel("Currency").selectOption("INR");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await button(page, "Review latest list").click();
    await expect(page.getByText(/Merge requires INR/)).toBeVisible();
    await expect(button(page, "Merge backup")).toHaveCount(0);
    await button(page, "Replace list").click();
    await button(page, "Confirm replacement").click();
    await expect(page.getByLabel("Currency")).toHaveValue("USD");
});
test("drop and resolve a differing origin explicitly", async ({ page }) => {
    await page.goto("/app/settings");
    await choose(page, file);
    await button(page, "Merge backup").click();
    await expect(page.getByText("Backup imported.")).toBeVisible();
    const changed = structuredClone(file);
    changed.plans[0].name = "Edited service";
    const dataTransfer = await page.evaluateHandle((content) => {
        const dt = new DataTransfer();
        dt.items.add(new File([content], "changed.json", { type: "application/json" }));
        return dt;
    }, JSON.stringify(changed));
    await page.locator(".backup-drop").dispatchEvent("drop", { dataTransfer });
    await expect(page.getByText(/5 identical · 1 conflicting/)).toBeVisible();
    await expect(button(page, "Merge backup")).toBeDisabled();
    await page.getByLabel("Use backup").check();
    await button(page, "Merge backup").click();
    await expect(page.getByText("Backup imported.")).toBeVisible();
    expect((await download(page)).plans[0].name).toBe("Edited service");
});
