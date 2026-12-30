import { expect, test } from "@playwright/test";
const origin = "http://127.0.0.1:3100";
test("public and private routes enforce browser policies", async ({ request }) => {
    for (const path of ["/", "/app", "/sign-in", "/auth/session"]) {
        const res = await request.get(path);
        expect(res.ok()).toBe(true);
        const headers = res.headers();
        expect(headers["x-powered-by"]).toBeUndefined();
        expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
        expect(headers["permissions-policy"]).toContain("camera=()");
        expect(headers["x-content-type-options"]).toBe("nosniff");
        expect(headers["referrer-policy"]).toBe("no-referrer");
        expect(headers["x-frame-options"]).toBe("DENY");
        if (path === "/auth/session")
            expect(headers["cache-control"]).toContain("no-store");
    }
});
test("rejects oversized and cross-origin changes before provider access", async ({
    request,
}) => {
    for (const path of [
        "/auth/start",
        "/auth/session",
        "/api/account",
        "/auth/workspace",
    ]) {
        const method = path === "/api/account" ? "DELETE" : "POST";
        const denied = await request.fetch(path, {
            method,
            headers: { origin: "https://other.example" },
            data: {},
        });
        expect(denied.status()).toBe(403);
        const data =
            path === "/auth/workspace"
                ? { commands: Array(501).fill({}) }
                : { notes: "x".repeat(4096) };
        const res = await request.fetch(path, { method, headers: { origin }, data });
        expect(res.status()).toBe(413);
        expect(res.headers()["cache-control"]).toContain("no-store");
    }
});

test("an oversized backup is rejected before reading the file", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("link", { name: "Import backup" }).click();
    await page.locator("#import input[type=file]").evaluate((node) => {
        const input = node as HTMLInputElement;
        const files = new DataTransfer();
        files.items.add(
            new File([new Uint8Array(8388609)], "oversize.json", {
                type: "application/json",
            }),
        );
        input.files = files.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await expect(page.getByText("Choose a backup of 8 MiB or less.")).toBeVisible();
    await expect(page.locator("#export strong")).toHaveText("0 subscriptions");
});
