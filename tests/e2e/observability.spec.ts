import { test, expect } from "@playwright/test";

test("health is uncached and exposes no deployment details", async ({ request }) => {
    const r = await request.get("/api/health");
    expect(r.status()).toBe(200);
    expect(r.headers()["cache-control"]).toContain("no-store");
    expect(await r.json()).toEqual({ service: "subtotal", status: "ok" });
});
test("browser reports use fixed categories and omit private details", async ({
    page,
}) => {
    const enabled = process.env.NEXT_PUBLIC_SUBTOTAL_TELEMETRY === "true";
    const analytics = process.env.NEXT_PUBLIC_SUBTOTAL_ANALYTICS === "true";
    const sent: unknown[] = [];
    await page.route("**/api/events", async (route) => {
        const req = route.request();
        const headers = await req.allHeaders();
        sent.push({
            body: req.postDataJSON(),
            cookie: headers.cookie,
            referrer: headers.referer,
        });
        await route.fulfill({ status: 204 });
    });
    await page
        .context()
        .addCookies([{ url: "http://127.0.0.1:3100", name: "fake", value: "private" }]);
    await page.goto("/?code=private");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => {
        for (let i = 0; i < 2; i++)
            window.dispatchEvent(
                new ErrorEvent("error", { message: "private@example.org" }),
            );
    });
    if (enabled) await expect.poll(() => sent.length).toBe(analytics ? 2 : 1);
    await page.waitForLoadState("networkidle");
    const expected = enabled ? [...(analytics ? ["view"] : []), "browser_error"] : [];
    expect(sent).toEqual(
        expected.map((kind) => ({
            body: { kind, area: "home" },
            cookie: undefined,
            referrer: undefined,
        })),
    );
});
test("browser privacy opt-out suppresses reporting", async ({ page }) => {
    const calls: string[] = [];
    await page.addInitScript(() =>
        Object.defineProperty(navigator, "globalPrivacyControl", { value: true }),
    );
    page.on("request", (r) => {
        if (r.url().endsWith("/api/events")) calls.push(r.url());
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => window.dispatchEvent(new Event("error")));
    await page.waitForLoadState("networkidle");
    expect(calls).toEqual([]);
});

test("collection respects the server switch and same-origin policy", async ({
    request,
    baseURL,
}) => {
    const enabled = process.env.SUBTOTAL_OBSERVABILITY === "true";
    const data = { kind: "browser_error", area: "home" };
    const send = (origin: string, body: object) =>
        request.post("/api/events", { headers: { origin }, data: body });
    expect((await send("https://outside.example", data)).status()).toBe(
        enabled ? 403 : 404,
    );
    expect(
        (await send(baseURL!, { ...data, email: "example@example.org" })).status(),
    ).toBe(enabled ? 400 : 404);
    expect((await send(baseURL!, data)).status()).toBe(enabled ? 204 : 404);
});
