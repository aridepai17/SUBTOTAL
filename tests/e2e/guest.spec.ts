import { readFile } from "node:fs/promises";
import { buildSync } from "esbuild";
import { test, expect, type Page } from "@playwright/test";
import type * as Guest from "../../src/data/guest";
import type { Workspace, Plan, Command } from "../../src/domain/schema";
import { demo, single } from "../../src/fixtures/samples";

declare global {
    interface Window {
        guest: typeof Guest;
    }
}
// Exercise the real adapter without adding a test endpoint to the app.
const script = buildSync({
    entryPoints: ["src/data/guest.ts"],
    bundle: true,
    platform: "browser",
    format: "iife",
    globalName: "guest",
    write: false,
}).outputFiles[0].text;
async function openGuest(page: Page) {
    await page.goto("/ui");
    await page.addScriptTag({ content: script });
    return page.evaluate(() => window.guest.readSnapshot());
}
function put(w: Workspace, name: string, existing?: Plan): Command {
    const plan = existing ?? {
        ...single.workspace.plans[0],
        id: crypto.randomUUID(),
        originId: crypto.randomUUID(),
        workspaceId: w.id,
    };
    return {
        schemaVersion: 1,
        type: "putPlan",
        currency: w.currency,
        expectedRevision: w.revision,
        operationId: crypto.randomUUID(),
        workspaceId: w.id,
        plan: { ...plan, name },
    };
}
function save(page: Page, c: Command) {
    return page.evaluate((input) => window.guest.applyCommand(input), c);
}

test("concurrent adds and independent edits survive reload and stale edits conflict", async ({
    page,
    context,
}) => {
    const other = await context.newPage();
    const [w, v] = await Promise.all([openGuest(page), openGuest(other)]);
    expect(v).toEqual(w);
    await Promise.all([save(page, put(w, "A")), save(other, put(v, "B"))]);
    const both = await page.evaluate(() => window.guest.readSnapshot());
    expect(both.plans).toHaveLength(2);
    const first = put(both, "First", both.plans[0]);
    await Promise.all([
        save(page, first),
        save(other, put(both, "Second", both.plans[1])),
    ]);
    await expect(save(other, put(both, "Stale", both.plans[0]))).rejects.toThrow(
        /record changed/,
    );
    const latest = await openGuest(page);
    expect(latest.revision).toBe(4);
    expect(latest.plans.map((p) => p.name)).toEqual(["First", "Second"]);
    expect(await save(page, first)).toEqual(latest);
});

test("receipt failure rolls back the write and retains an exportable retry", async ({
    page,
}) => {
    const w = await openGuest(page);
    const c = put(w, "Unsaved");
    const recovery = await page.evaluate(async (input) => {
        const original = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (...args) {
            if (this.name === "operations")
                throw new DOMException("Full", "QuotaExceededError");
            return original.apply(this, args);
        };
        try {
            await window.guest.applyCommand(input);
        } catch (e) {
            if (!(e instanceof window.guest.StorageFailure)) throw e;
            return JSON.parse(await window.guest.exportDraft(e).text());
        } finally {
            IDBObjectStore.prototype.add = original;
        }
    }, c);
    expect(recovery.draft).toEqual(c);
    expect(await page.evaluate(() => window.guest.readSnapshot())).toEqual(w);
    expect((await save(page, recovery.draft)).revision).toBe(1);
});

test("unknown snapshots remain exportable without being reset", async ({ page }) => {
    await openGuest(page);
    await page.evaluate(
        () =>
            new Promise<void>((resolve, reject) => {
                const request = indexedDB.open("subtotal-guest");
                request.onsuccess = () => {
                    const db = request.result;
                    const tx = db.transaction("snapshots", "readwrite");
                    tx.objectStore("snapshots").put({ schemaVersion: 99 }, "guest");
                    tx.oncomplete = () => {
                        db.close();
                        resolve();
                    };
                    tx.onabort = () => reject(tx.error);
                };
                request.onerror = () => reject(request.error);
            }),
    );
    await expect(page.evaluate(() => window.guest.readSnapshot())).rejects.toThrow(
        /Cannot read/,
    );
    expect(
        await page.evaluate(async () =>
            JSON.parse(await (await window.guest.exportRecovery()).text()),
        ),
    ).toEqual({ schemaVersion: 99 });
});

test("blocked storage keeps a draft for retry", async ({ page }) => {
    const w = await openGuest(page);
    const c = put(w, "Blocked");
    const draft = await page.evaluate(async (input) => {
        Object.defineProperty(window, "indexedDB", {
            get() {
                throw new DOMException("Blocked", "SecurityError");
            },
        });
        try {
            await window.guest.applyCommand(input);
        } catch (e) {
            if (e instanceof window.guest.StorageFailure) return e.draft;
            throw e;
        }
    }, c);
    expect(draft).toEqual(c);
    expect(await openGuest(page)).toEqual(w);
    expect((await save(page, c)).revision).toBe(1);
});

declare global {
    interface Window {
        seen: number[];
        stopGuest: () => void;
    }
}

for (const messaging of [true, false]) {
    test(
        messaging
            ? "a committed write refreshes the other tab"
            : "foreground refresh catches up without messaging",
        async ({ page, context }) => {
            const w = await openGuest(page);
            const other = await context.newPage();
            await openGuest(other);
            await other.evaluate((enabled) => {
                if (!enabled)
                    Object.defineProperty(window, "BroadcastChannel", {
                        value: undefined,
                    });
                window.seen = [];
                window.stopGuest = window.guest.subscribe(
                    (w) => window.seen.push(w.revision),
                    () => window.seen.push(-1),
                );
            }, messaging);
            const revisions = () => other.evaluate(() => window.seen);
            await expect.poll(revisions).toEqual([0]);
            await save(page, put(w, "Remote"));
            if (!messaging) {
                expect(await revisions()).toEqual([0]);
                await other.bringToFront();
                await other.evaluate(() =>
                    document.dispatchEvent(new Event("visibilitychange")),
                );
            }
            await expect.poll(revisions).toEqual([0, 1]);
            await other.evaluate(() => window.stopGuest());
        },
    );
}

test("a guest can open a saved detail directly and return to its row", async ({
    page,
}) => {
    const w = await openGuest(page);
    const saved = await save(page, put(w, "Music"));
    const detail = "/app/subscriptions/" + saved.plans[0].id;
    await page.goto(detail);
    await expect(page.locator("h1")).toHaveText("Music");
    await page.getByText("All subscriptions").click();
    const row = page.getByRole("link", { name: /Music/ });
    await row.click();
    await expect(page.locator("h1")).toHaveText("Music");
    await page.goBack();
    await expect(row).toBeFocused();
    await page.goForward();
    await expect(page.locator("h1")).toHaveText("Music");
    await page.goBack();
    await expect(row).toBeFocused();
    await page.goForward();
    await page.getByText("All subscriptions").click();
    await expect(page.locator("h1")).toHaveText("Subscriptions");
    await expect(page.locator("h1")).toBeFocused();
});

test("the subscription list reflects writes from another tab without reload", async ({
    page,
    context,
}) => {
    const writer = await context.newPage();
    const w = await openGuest(writer);
    await page.goto("/app/subscriptions");
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
    await save(writer, put(w, "New plan"));
    await expect(page.getByRole("link", { name: /New plan/ })).toBeVisible();
});

test("four charges share one compact marker and open in service order", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 720 });
    const w = await openGuest(page);
    for (const name of ["Zinc", "Bass", "Atom", "Cloud"]) await save(page, put(w, name));
    await page.goto("/app?month=2026-12");
    const cell = page.locator("#date-2026-12-28");
    await expect(cell).toContainText("+3");
    await expect(cell).toHaveAccessibleName(/4 charges, \$47.96/);
    expect(await cell.evaluate((el) => el.clientWidth)).toBeGreaterThanOrEqual(44);
    await cell.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("link")).toHaveText([/Atom/, /Bass/, /Cloud/, /Zinc/]);
    await expect(dialog).toContainText("Daily total · $47.96");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test("an all-paused workspace opens the paused filter", async ({ page }) => {
    const w = await openGuest(page);
    const { plan } = put(w, "Music") as Extract<Command, { type: "putPlan" }>;
    await save(
        page,
        put(w, "Music", {
            ...plan,
            lifecycle: [{ kind: "paused", startsOn: w.trackingStart }],
        }),
    );
    await page.goto("/app?view=upcoming");
    await page.getByText(/View paused plans/).click();
    await expect(page).toHaveURL(/status=paused/);
    await expect(page.getByRole("link", { name: /Music paused/ })).toBeVisible();
});

test("Undo offers review when another tab edited the creation", async ({
    page,
    context,
}) => {
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "Add subscription" }).click();
    await page.getByRole("button", { name: "Spotify", exact: false }).click();
    await page.getByLabel(/Monthly price/).fill("9");
    await page.getByText("Save subscription").click();
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(undo).toBeVisible();
    const writer = await context.newPage();
    const w = await openGuest(writer);
    await save(writer, put(w, "Edited", w.plans[0]));
    await undo.click();
    await expect(page.getByText(/Edited changed since creation/)).toBeVisible();
    await page.getByRole("link", { name: "Review", exact: true }).click();
    await expect(page.locator("h1")).toHaveText("Edited");
});

test("filtering clears hidden selections before pause and deletion", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    const w = await openGuest(page);
    for (const name of ["Music", "Movie", "Drive"]) {
        const c = put(w, name) as Extract<Command, { type: "putPlan" }>;
        c.plan.category = name === "Drive" ? "Storage" : "Media";
        c.plan.schedules[0].anchor = c.plan.schedules[0].startsOn = "2025-01-01";
        c.plan.prices[0].effectiveFrom = "2025-01-01";
        await save(page, c);
    }
    await page.goto("/app/subscriptions");
    const search = page.getByRole("searchbox");
    await search.fill("  mEDia  ");
    await expect(page.locator(".sub-line a")).toHaveCount(2);
    await page.getByText("Clear search").click();
    for (const name of ["Select Drive", "Select all visible"]) {
        const box = page.getByRole("checkbox", { name, exact: true });
        const label = box.locator("..");
        await expect(label).toHaveCSS("width", "44px");
        await expect(label).toHaveCSS("height", "44px");
        await label.click({ position: { x: 40, y: 4 } });
        await expect(box).toBeChecked();
        await expect(page).toHaveURL(/\/app\/subscriptions$/);
        if (name === "Select Drive") await box.uncheck();
    }
    await expect(page.getByRole("status")).toContainText("3 selected");
    await page.getByRole("combobox", { name: "Category" }).selectOption("Media");
    await expect(page.getByRole("status")).toContainText("2 selected");
    const pause = page.getByText("Pause selected");
    await pause.press("Enter");
    await page.getByText("Go back").click();
    await expect(pause).toBeFocused();
    await pause.press("Enter");
    await expect(page.getByRole("alertdialog")).not.toContainText("Drive");
    await page.getByText("Confirm pause").press("Enter");
    await expect(page.locator("h1")).toBeFocused();
    await expect(page.locator(".sub-grid .paused")).toHaveCount(2);
    await page.getByText("Reset filters").click();
    const drive = page.getByRole("link", { name: /Drive active/ });
    await expect(drive).toBeVisible();
    await page.getByRole("button", { name: /paused 2/i }).click();
    await page.getByLabel("Select all visible").check();
    await page.getByText("Delete selected").click();
    await expect(page.getByRole("alertdialog")).toContainText("charge history");
    await page.getByText("Confirm delete").press("Enter");
    await expect(page.locator("h1")).toBeFocused();
    await expect(page.getByText(/No matching subscriptions/)).toBeVisible();
    await page.getByText("Reset filters").click();
    await expect(drive).toBeVisible();
    await expect(page.locator(".sub-line a")).toHaveCount(1);
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    await page.getByRole("button", { name: "Actions for Drive" }).click();
    await page.getByRole("menuitem", { name: "Pause" }).click();
    await page.getByText("Confirm pause").click();
    await expect(page.getByRole("link", { name: /Drive paused/ })).toBeVisible();
    await page.getByRole("button", { name: "Actions for Drive" }).click();
    await page.getByRole("menuitem", { name: "Resume" }).click();
    await page.getByText("Confirm resume").click();
    await expect(drive).toBeVisible();
});

test("Back restores private search and the focused service", async ({ page }) => {
    const w = await openGuest(page);
    await save(page, put(w, "Alpha"));
    await save(page, put(w, "Beta"));
    await page.goto("/app/subscriptions");
    const search = page.getByRole("searchbox");
    await search.fill("Beta");
    await page.getByRole("combobox", { name: "Sort by" }).selectOption("Name");
    const beta = page.getByRole("link", { name: /Beta/ });
    await beta.click();
    await expect(page.locator("h1")).toHaveText("Beta");
    await page.goBack();
    await expect(search).toHaveValue("Beta");
    await expect(beta).toBeFocused();
    await expect(page.getByRole("combobox", { name: "Sort by" })).toHaveValue("Name");
    expect(page.url()).not.toContain("Beta");
});

test("detail preserves scheduled prices and confirms only affected payments", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 750 });
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const seed = demo.workspace.plans.find((p) => p.name === "Spotify")!;
    await save(page, put(w, "Spotify", { ...seed, workspaceId: w.id }));
    await page.goto("/app/subscriptions");
    const row = page.getByRole("link", { name: /Spotify/ });
    await row.click();
    const stats = page.locator(".plan-stats");
    await expect(stats).toContainText("$68.94");
    expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    for (const [date, price] of [
        ["2027-01-01", "14"],
        ["2026-08-01", "9"],
    ]) {
        await page.getByRole("button", { name: "Add price change" }).click();
        await page.getByLabel(/Monthly price/).fill(price);
        await page.getByLabel("Price effective date").fill(date);
        if (price === "9") {
            await page.getByText("Save changes").click();
            const confirm = page.getByLabel("Confirm historical correction");
            await expect(confirm).toBeFocused();
            await expect(page.getByRole("dialog")).toContainText(
                "Review 2 earlier charges",
            );
            await confirm.check();
        }
        await page.getByText("Save changes").click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(stats).toContainText("$14.00");
        await expect(stats).toContainText("$143.88");
        await expect(page.locator(".plan-prices")).toContainText("Scheduled");
    }
    await expect(stats).toContainText("$64.96");
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(row).toBeFocused();
});
test("deletion in another tab keeps unsaved text available for copying", async ({
    page,
    context,
}) => {
    const w = await openGuest(page);
    const saved = await save(page, put(w, "Music"));
    const planId = saved.plans[0].id;
    await page.goto("/app/subscriptions/" + planId);
    await page.getByText("Edit subscription").click();
    await page.getByLabel("Service", { exact: true }).fill("Keep me");
    const writer = await context.newPage();
    const snapshot = await openGuest(writer);
    await save(writer, {
        type: "deletePlan",
        planId,
        expectedRevision: snapshot.revision,
        workspaceId: snapshot.id,
        operationId: crypto.randomUUID(),
        schemaVersion: 1,
    });
    await page.bringToFront();
    await expect(page.getByLabel("Unsaved changes")).toHaveValue(/Keep me/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByText("All subscriptions").click();
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
});

test("detail previews resume and exits to the list after deletion", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const seed = demo.workspace.plans.find((p) => p.name === "Spotify")!;
    await save(page, put(w, "Spotify", { ...seed, workspaceId: w.id }));
    await page.goto("/app/subscriptions/" + seed.id);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Pause").click();
    await expect(page.getByRole("alertdialog")).toContainText(
        "provider may still charge",
    );
    await button("Confirm pause").click();
    await expect(page.locator(".plan-stats")).toContainText("None");
    await button("Resume").click();
    await expect(page.getByRole("alertdialog")).toContainText("16/01/2027");
    await button("Confirm resume").click();
    await expect(page.locator(".plan-stats")).toContainText("16/01/2027");
    await button("Delete from Subtotal").click();
    await button("Confirm delete").click();
    await expect(page).toHaveURL(/\/app\/subscriptions$/);
    await expect(page.getByText("No subscriptions yet")).toBeVisible();
});
test("sample detail returns to the originating calendar view", async ({ page }) => {
    await page.goto("/app?sample=1&view=upcoming");
    const row = page.locator(".agenda-row a").nth(1);
    await row.click();
    await expect(page.getByText("No payments during the free trial.")).toBeVisible();
    await expect(page.getByText("Add price change")).toHaveCount(0);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await expect(page).toHaveURL(/view=upcoming/);
    await expect(row).toBeFocused();
});

test("full editor retains a historical date when the amount returns to the latest price", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 750 });
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const seed = demo.workspace.plans.find((p) => p.name === "Spotify")!;
    await save(page, put(w, "Spotify", { ...seed, workspaceId: w.id }));
    await page.goto("/app/subscriptions/" + seed.id);
    await page.getByRole("button", { name: "Edit subscription" }).click();
    const amount = page.getByLabel(/Monthly price/);
    const date = page.getByLabel("Price effective date");
    await amount.fill("12");
    await date.fill("2026-08-01");
    await amount.fill("11.99");
    await expect(date).toHaveValue("2026-08-01");
    await date.fill("");
    await expect(date).toHaveCount(0);
    await amount.fill("12");
    await date.fill("2026-08-01");
    await amount.fill("11.99");
    await page.getByText("Save changes").click();
    const confirm = page.getByLabel("Confirm historical correction");
    await expect(confirm).toBeFocused();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Review 2 earlier charges");
    await expect(dialog).toContainText("16/08/2026 · $10.99 → $11.99");
    await expect(dialog).toContainText("16/09/2026 · $10.99 → $11.99");
    await confirm.check();
    await page.getByText("Save changes").click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".plan-stats")).toContainText("$70.94");
    await expect(page.locator(".plan-prices")).toContainText("01/10/2026");
});

test("conversion-day cancellation survives help, reload and a later restart", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 750 });
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const trial = demo.workspace.plans.find((p) => p.name === "Duolingo Max")!;
    await save(page, put(w, trial.name, { ...trial, workspaceId: w.id }));
    await page.goto("/app/subscriptions/" + trial.id);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("Mark as cancelled").click();
    const date = page.getByLabel("First day without billing");
    await date.fill("2027-01-02");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("First excluded renewal · 02/01/2027");
    await dialog.getByText("How to cancel").click();
    await button("I’ve cancelled it").click();
    await expect(date).toHaveValue("2027-01-02");
    await button("Confirm cancellation").click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(button("Undo cancellation")).toBeVisible();
    await expect(page.locator(".plan-stats")).toContainText("None");
    await expect(page.getByText(/First charge on/)).toHaveCount(0);
    await page.clock.setFixedTime(new Date("2027-01-04T12:00:00Z"));
    await page.reload();
    await button("Restart").click();
    await page.getByLabel("Restart date").fill("2027-02-01");
    await page.getByLabel(/New price/).fill("20");
    await expect(dialog).toContainText("First payment · 01/02/2027");
    await button("Confirm restart").click();
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.locator(".plan-stats")).toContainText("$20.00");
    await expect(page.locator(".plan-stats")).toContainText("01/02/2027");
    await expect(page.locator(".plan-stats")).toContainText("$0.00");
});

test("list cancellation requires approval again after the cutoff changes", async ({
    page,
}) => {
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const p = demo.workspace.plans.find((p) => p.name === "Spotify")!;
    await save(page, put(w, p.name, { ...p, workspaceId: w.id }));
    await page.goto("/app/subscriptions");
    const actions = page.getByRole("button", { name: "Actions for Spotify" });
    const open = async () => {
        await actions.click();
        await page.getByRole("menuitem", { name: "Mark as cancelled" }).click();
    };
    await open();
    await page.getByText("Keep it").click();
    await expect(actions).toBeFocused();
    await open();
    await page.keyboard.press("Escape");
    await expect(actions).toBeFocused();
    await open();
    const date = page.getByLabel("First day without billing");
    await date.fill("2026-11-16");
    const confirm = page.getByText("Confirm cancellation");
    await expect(confirm).toBeDisabled();
    const check = page.getByLabel("Remove these past estimates");
    await check.check();
    await date.fill("2026-12-16");
    await expect(confirm).toBeDisabled();
    await check.check();
    await confirm.click();
    await expect(page.locator(".sub-grid .cancelled")).toHaveCount(1);
    await expect(actions).toBeFocused();
    await actions.click();
    await page.getByRole("menuitem", { name: "Restart" }).click();
    await page.getByRole("button", { name: "Go back", exact: true }).click();
    await expect(actions).toBeFocused();
    await page.goto("/app/subscriptions/" + p.id);
    await expect(page.locator(".plan-stats")).toContainText("$56.95");
});

test("list cancellation focuses the heading when the active row leaves its filter", async ({
    page,
}) => {
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const p = demo.workspace.plans.find((p) => p.name === "Spotify")!;
    await save(page, put(w, p.name, { ...p, workspaceId: w.id }));
    await page.goto("/app/subscriptions");
    await page.getByRole("button", { name: "active 1", exact: true }).click();
    const actions = page.getByRole("button", { name: "Actions for Spotify" });
    await actions.focus();
    await actions.press("Enter");
    await page.getByRole("menuitem", { name: "Mark as cancelled" }).press("Enter");
    await page.getByRole("button", { name: "Confirm cancellation", exact: true }).click();
    await expect(actions).toHaveCount(0);
    await expect(page.locator("h1")).toBeFocused();
});
test("Settings counts and exports paused plans and locks currency", async ({ page }) => {
    const w = await openGuest(page);
    const { plan } = put(w, "Music") as Extract<Command, { type: "putPlan" }>;
    await save(
        page,
        put(w, "Music", {
            ...plan,
            lifecycle: [{ kind: "paused", startsOn: w.trackingStart }],
        }),
    );
    await page.goto("/app/settings");
    await expect(page.getByLabel("Currency")).toBeDisabled();
    await expect(page.getByText("1 subscription", { exact: true })).toBeVisible();
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const file = JSON.parse(await readFile(await (await pending).path(), "utf8"));
    expect(file.plans).toHaveLength(1);
    expect(file.plans[0].lifecycle[0].kind).toBe("paused");
    await page.reload();
    await expect(page.locator("#export time")).toHaveAttribute(
        "datetime",
        file.exportedAt,
    );
});

test("calendar dates follow all saved guest formats", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    const w = await openGuest(page);
    const trial = demo.workspace.plans.find((p) => p.name === "Duolingo Max")!;
    await save(page, put(w, trial.name, { ...trial, workspaceId: w.id }));
    for (const [format, date, compact] of [
        ["iso", "2027-01-02", "01-02"],
        ["day-first", "02/01/2027", "02/01"],
        ["month-first", "01/02/2027", "01/02"],
    ]) {
        await page.goto("/app/settings");
        await page.getByLabel("Date format").selectOption(format);
        await expect(page.getByText("Saved in this browser.")).toBeVisible();
        await page.goto("/app?month=2027-01");
        await expect(page.locator(".trial-banner")).toContainText("from " + date);
        const row = page.locator(".agenda-date").first();
        await expect(row).toHaveText(compact);
        await expect(row).toHaveAccessibleName("Show Duolingo Max on " + date);
        const cell = page.locator("#date-2027-01-02");
        await expect(cell).toHaveAccessibleName(new RegExp("^" + date + ","));
        await cell.click();
        await expect(page.getByRole("dialog").getByRole("heading")).toHaveText(date);
        await page.keyboard.press("Escape");
        await expect(cell).toBeFocused();
    }
});
