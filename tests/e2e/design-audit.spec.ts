import { expect, test } from "@playwright/test";
import axe from "axe-core";

const routes = [
    ["/", ".preview .cal-days"],
    ["/demo", ".preview .cal-days"],
    ["/app", ".cal-days"],
    ["/app/subscriptions", ".shell-empty"],
    ["/app/insights", ".in-empty"],
    ["/app/settings", ".settings select"],
    ["/sign-in", ".sign h1"],
];

for (const width of [375, 1280]) {
    for (const [route, ready] of routes) {
        test("design audit at " + width + " on " + route, async ({ page }) => {
            await page.setViewportSize({ width, height: 812 });
            await page.emulateMedia({
                colorScheme: width === 375 ? "dark" : "light",
                reducedMotion: "reduce",
            });
            await page.goto(route);
            await expect(page.locator(ready).first()).toBeVisible();
            await page.evaluate(() => document.fonts.ready);
            await page.addScriptTag({ content: axe.source });
            const result = await page.evaluate(async () => {
                const engine = (window as typeof window & { axe: typeof axe }).axe;
                const scan = await engine.run({
                    runOnly: {
                        type: "tag",
                        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
                    },
                });
                return {
                    overflow: document.documentElement.scrollWidth - innerWidth,
                    violations: scan.violations.map((rule) => ({
                        rule: rule.id,
                        nodes: rule.nodes.map((n) => n.target),
                    })),
                };
            });
            expect(result).toEqual({ overflow: 0, violations: [] });
        });
    }
}
