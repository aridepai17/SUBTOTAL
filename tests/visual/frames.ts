import { expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { single } from "../../src/fixtures/samples";
import frames from "../../docs/design/frames.json";

export const references = frames;
export const heights: Record<number, number> = {
    320: 568,
    375: 812,
    455: 900,
    640: 400,
    851: 738,
    1280: 1080,
};

export async function checkWidth(page: Page) {
    await page.evaluate(async () => {
        await document.fonts.ready;
    });
    const dimensions = await page.evaluate(() => ({
        page: document.documentElement.scrollWidth,
        viewport: innerWidth,
    }));
    expect(dimensions.page, page.url()).toBeLessThanOrEqual(dimensions.viewport);
}

export async function onePlan(page: Page, stress = false) {
    const source = structuredClone(single.workspace);
    if (stress) {
        source.currency = "INR";
        source.plans[0].name = "Subscription".repeat(5);
        source.plans[0].prices[0].amountMinor = 98765432100;
    }
    const adapter = buildSync({
        entryPoints: ["src/data/guest.ts"],
        bundle: true,
        platform: "browser",
        format: "iife",
        globalName: "guest",
        write: false,
    }).outputFiles[0].text;
    await page.clock.setFixedTime(new Date(single.today + "T12:00:00Z"));
    await page.goto("/ui");
    await page.addScriptTag({ content: adapter });
    await page.evaluate(async (w) => {
        const current = await window.guest.readSnapshot();
        await window.guest.applyCommand({
            type: "restoreGuest",
            schemaVersion: 1,
            workspaceId: current.id,
            operationId: crypto.randomUUID(),
            expectedRevision: current.revision,
            preferences: w.preferences,
            trackingStart: w.trackingStart,
            timeZone: w.timeZone,
            currency: w.currency,
            plans: w.plans.map((p) => ({ ...p, workspaceId: current.id })),
        });
    }, source);
}
