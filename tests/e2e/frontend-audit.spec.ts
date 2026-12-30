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

test("first plan save restores focus after a delayed list refresh", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/app/subscriptions");
    const origin = page.getByRole("button", { name: "Add your first plan" });
    const header = page
        .locator("header")
        .getByRole("button", { name: "Add subscription" });
    await origin.press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Spotify" }).click();
    await dialog.getByLabel(/Monthly price/).fill("8.99");

    // Hold the guest change notification until after close autofocus has run.
    await page.evaluate(() => {
        const post = BroadcastChannel.prototype.postMessage;
        BroadcastChannel.prototype.postMessage = function (message: unknown) {
            if (this.name === "subtotal-guest-changed") {
                BroadcastChannel.prototype.postMessage = post;
                return;
            }
            post.call(this, message);
        };
    });
    await dialog.getByRole("button", { name: "Save subscription" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(origin).toBeVisible();
    await expect(header).toBeFocused();

    // Deliver the delayed notification and verify that the origin disappears.
    await page.evaluate(() => window.dispatchEvent(new Event("subtotal-guest-changed")));
    await expect(page.getByRole("link", { name: /Spotify/ })).toBeVisible();
    await expect(origin).toHaveCount(0);
    await expect(header).toBeFocused();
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

test("late screen focus does not interrupt an active Insights keyboard control", async ({
    page,
}) => {
    await onePlan(page);
    await page.addInitScript(() => {
        // Hold frames scheduled after the screen mounts, even on a fast CI worker.
        const request = window.requestAnimationFrame.bind(window);
        const cancel = window.cancelAnimationFrame.bind(window);
        const pending = new Map<number, FrameRequestCallback>();
        let next = -1;
        window.requestAnimationFrame = (callback) => {
            if (!document.querySelector(".shell-screen h1")) return request(callback);
            const id = next--;
            pending.set(id, callback);
            document.documentElement.dataset.heldScreenFrame = "true";
            return id;
        };
        window.cancelAnimationFrame = (id) => {
            if (!pending.delete(id)) cancel(id);
        };
        window.addEventListener(
            "subtotal-test-release-frames",
            () => {
                window.requestAnimationFrame = request;
                window.cancelAnimationFrame = cancel;
                for (const callback of pending.values()) callback(performance.now());
                pending.clear();
            },
            { once: true },
        );
    });

    await page.goto("/app/insights");
    const range = page.getByRole("button", { name: "12 months", exact: true });
    await expect(page.locator("html")).toHaveAttribute("data-held-screen-frame", "true");
    await range.press("Enter");
    await expect(range).toHaveAttribute("aria-pressed", "true");
    await expect(range).toBeFocused();

    // Run the deferred navigation focus after the real keyboard interaction.
    await page.evaluate(() =>
        window.dispatchEvent(new Event("subtotal-test-release-frames")),
    );
    await expect(range).toBeFocused();
});
