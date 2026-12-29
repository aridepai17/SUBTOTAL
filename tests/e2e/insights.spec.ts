import { test, expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { demo, single } from "../../src/fixtures/samples";

const adapter = buildSync({
    entryPoints: ["src/data/guest.ts"],
    bundle: true,
    platform: "browser",
    format: "iife",
    globalName: "guest",
    write: false,
}).outputFiles[0].text;
async function seed(page: Page, source = demo.workspace) {
    await page.clock.setFixedTime(new Date("2026-12-27T12:00:00Z"));
    await page.goto("/ui");
    await page.addScriptTag({ content: adapter });
    return page.evaluate(async (w) => {
        const current = await window.guest.readSnapshot();
        return window.guest.applyCommand({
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
test("Insights reconciles months, preserves selections and leaves guest storage untouched", async ({
    page,
}) => {
    const before = await seed(page);
    await page.goto("/app/insights");
    const metrics = page.locator(".in-metrics dd");
    await expect(metrics).toHaveText(["$245.82", "$40.97", "$684.64"]);
    await expect(page.locator(".in-category b:last-child")).toHaveText([
        "$39.06",
        "$15.00",
        "$2.99",
    ]);
    await expect(page.getByText(/\$2.99 scheduled from today/)).toBeVisible();
    const month = page.getByRole("button", { name: /October 2026/ });
    await month.click();
    await expect(page.locator(".in-detail li b")).toHaveText([
        "$15.49",
        "$11.99",
        "$12.00",
        "$2.99",
    ]);
    await month.press("ArrowRight");
    await expect(page.getByRole("button", { name: /November 2026/ })).toBeFocused();
    await page.getByText("12 months", { exact: true }).click();
    await expect(page.locator(".in-detail h2")).toHaveText("November 2026");
    await expect(
        page.getByRole("button", { name: /February 2026, Unknown/ }),
    ).toBeVisible();
    await expect(metrics.nth(1)).toHaveText("$40.97");
    await page.getByText("View data table").click();
    await expect(page.getByRole("table")).toContainText("$42.47");
    await page.getByRole("button", { name: /January 2026/ }).click();
    await page.getByText("6 months", { exact: true }).click();
    await expect(page.locator(".in-detail h2")).toHaveText("December 2026");
    const output = page.locator(".in-what output strong");
    await expect(output).toHaveText("$0.00");
    await expect(page.getByRole("checkbox", { name: /Duolingo/ })).toHaveCount(0);
    const spotify = page.getByRole("checkbox", { name: /Spotify/ });
    await spotify.check();
    await page.getByRole("checkbox", { name: /Amazon Prime/ }).check();
    await expect(output).toHaveText("$282.88");
    await spotify.uncheck();
    await expect(output).toHaveText("$139.00");
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(output).toHaveText("$0.00");
    await spotify.check();
    await page.getByRole("navigation").getByText("Settings").click();
    await expect(page.locator("h1")).toHaveText("Settings");
    await page.getByRole("navigation").getByText("Insights").click();
    await expect(output).toHaveText("$0.00");
    await page.addScriptTag({ content: adapter });
    expect(await page.evaluate(() => window.guest.readSnapshot())).toEqual(before);
});
test("empty and short histories offer Add and reserve the demo link for empty lists", async ({
    page,
}) => {
    await page.goto("/app/insights");
    await expect(page.getByRole("link", { name: "Explore the demo" })).toHaveAttribute(
        "href",
        "/demo",
    );
    await page.locator("main").getByText("Add subscription").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await seed(page, single.workspace);
    await page.goto("/app/insights");
    await expect(page.getByText("More history needed")).toBeVisible();
    await expect(page.getByRole("link", { name: "Explore the demo" })).toHaveCount(0);
    await page.locator("main").getByText("Add subscription").click();
    await expect(page.getByLabel("Service", { exact: true })).toBeVisible();
});
for (const width of [375, 851, 1280]) {
    test(`demo Insights keeps scrolling inside the chart at ${width}px`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 850 });
        await page.goto("/demo");
        await page.getByRole("button", { name: "Insights" }).click();
        await page.getByRole("button", { name: "12 months" }).click();
        await expect(page.locator(".in-rail button")).toHaveCount(12);
        // Bring the rail into vertical view without changing its horizontal offset.
        await page.locator(".in-rail").scrollIntoViewIfNeeded();
        await expect(page.locator(".in-rail [aria-pressed=true]")).toBeInViewport({
            ratio: 0.99,
        });
        await page.getByText("View data table").click();
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await expect(page.locator(".in-changes")).toContainText("$10.99 → $11.99");
    });
}

test("What changed explains a new billing frequency with an unchanged price", async ({
    page,
}) => {
    const p = single.workspace.plans[0];
    const before = await seed(page, {
        ...single.workspace,
        trackingStart: "2026-10-01",
        plans: [
            {
                ...p,
                prices: [{ effectiveFrom: "2026-10-01", amountMinor: 1199 }],
                schedules: [
                    {
                        startsOn: "2026-10-01",
                        anchor: "2026-10-01",
                        cycle: "monthly",
                        endsBefore: "2026-12-01",
                    },
                    { startsOn: "2026-12-01", anchor: "2026-12-01", cycle: "weekly" },
                ],
            },
        ],
    });
    await page.goto("/app/insights");
    const change = page
        .locator(".in-changes li")
        .filter({ hasText: "Billing frequency changed" });
    await expect(change).toContainText("monthly → weekly");
    await expect(change.locator("time")).toHaveAttribute("datetime", "2026-12-01");
    await expect(page.locator(".in-changes")).not.toContainText(
        /Price increased|Price decreased/,
    );
    await expect(page.locator(".in-metrics dd").nth(2)).toHaveText("$623.48");
    await page.addScriptTag({ content: adapter });
    expect(await page.evaluate(() => window.guest.readSnapshot())).toEqual(before);
});
