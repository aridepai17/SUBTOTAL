import { expect, test } from "@playwright/test";
import { checkWidth, onePlan } from "../visual/frames";

for (const width of [320, 375, 851, 1280]) {
    test("public navigation follows its visible order at " + width, async ({ page }) => {
        await page.setViewportSize({ width, height: 812 });
        await page.goto("/");
        await expect(page.getByRole("navigation", { name: "Explore" })).toHaveCount(1);
        const links = page.locator("header a:visible, header button:visible");
        const boxes = await links.evaluateAll((nodes) =>
            nodes.map((node) => {
                const { x, y, width, height } = node.getBoundingClientRect();
                return { x, y, width, height };
            }),
        );
        for (let i = 0; i < boxes.length; i++) {
            expect(boxes[i].height).toBeGreaterThanOrEqual(44);
            expect(boxes[i].width).toBeGreaterThanOrEqual(44);
            if (i > 0) {
                const previous = boxes[i - 1];
                expect(
                    boxes[i].y >= previous.y + previous.height - 2 ||
                        (Math.abs(boxes[i].y - previous.y) < 8 &&
                            boxes[i].x > previous.x),
                ).toBe(true);
            }
        }
        await links.first().focus();
        for (let i = 1; i < boxes.length; i++) {
            await page.keyboard.press("Tab");
            await expect(links.nth(i)).toBeFocused();
        }
        await checkWidth(page);
    });
}

test("empty list and Insights actions return keyboard focus to their origin", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 812 });
    for (const [route, name] of [
        ["/app/subscriptions", "Add your first plan"],
        ["/app/insights", "Add subscription"],
    ]) {
        await page.goto(route);
        const add = page.locator("main").getByRole("button", { name, exact: true });
        await expect(add).toBeVisible();
        if (route.endsWith("subscriptions")) {
            await expect(page.locator(".sub-summary")).toHaveCount(0);
            await expect(page.getByRole("link", { name: "Import backup" })).toBeVisible();
        }
        await add.press("Enter");
        await expect(page.getByRole("dialog")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(add).toBeFocused();
    }
});

test("compact list filters fit together and a populated list retains its totals", async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await onePlan(page);
    await page.goto("/app/subscriptions");
    await expect(page.locator(".sub-summary")).toBeVisible();
    await expect(page.locator(".sub-summary")).toHaveCSS("box-shadow", "none");
    const category = page.getByRole("combobox", { name: "Category", exact: true });
    const sort = page.getByRole("combobox", { name: "Sort by", exact: true });
    expect(
        Math.abs((await category.boundingBox())!.y - (await sort.boundingBox())!.y),
    ).toBeLessThan(2);
    await sort.selectOption("Monthly price");
    await expect(page.getByText(/Sorted by monthly equivalent/)).toBeVisible();
    await checkWidth(page);
});

test("selected calendar day and Insights range have contrasting keyboard focus", async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/");
    const day = page.locator("#date-2026-12-31");
    await day.press("Enter");
    await expect(day).toHaveAttribute("aria-pressed", "true");
    await expect(day).toBeFocused();
    await expect(day).toHaveCSS("outline-color", "rgb(0, 0, 0)");
    await expect(day).toHaveCSS("outline-style", "solid");
    await onePlan(page);
    await page.goto("/app/insights");
    const range = page.getByRole("button", { name: "6 months", exact: true });
    await range.press("Enter");
    await expect(range).toBeFocused();
    await expect(range).toHaveCSS("outline-color", "rgb(0, 0, 0)");
    await expect(range).toHaveCSS("outline-style", "solid");
});
