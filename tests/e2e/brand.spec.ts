import { expect, test } from "@playwright/test";

test("landing page serves the receipt favicon, touch icon and launcher assets", async ({
    page,
    request,
}) => {
    await page.goto("/");
    const favicon = await page.locator('link[rel="icon"]').first().getAttribute("href");
    expect(favicon).toMatch(/^\/favicon\.ico(\?|$)/);
    const bytes = await (await request.get(favicon!)).body();
    expect(bytes.readUInt16LE(2)).toBe(1);
    expect(bytes.readUInt16LE(4)).toBe(3);
    expect([0, 1, 2].map((i) => bytes[6 + 16 * i])).toEqual([16, 32, 48]);

    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
        "href",
        "/manifest.webmanifest",
    );
    const manifest = await (await request.get("/manifest.webmanifest")).json();
    expect(manifest).toMatchObject({
        name: "Subtotal",
        start_url: "/app",
        display: "standalone",
        icons: [
            { sizes: "192x192", purpose: "any" },
            { sizes: "512x512", purpose: "any" },
            { sizes: "512x512", purpose: "maskable" },
        ],
    });
    const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    expect(apple).toBe("/brand/180.png");
    for (const { src, sizes } of [
        ...manifest.icons,
        { src: apple, sizes: "180x180" },
        { src: "/brand/share.png", sizes: "1200x630" },
    ]) {
        const size = await page.evaluate(async (path: string) => {
            const img = new Image();
            img.src = path;
            await img.decode();
            return img.naturalWidth + "x" + img.naturalHeight;
        }, src);
        expect(size).toBe(sizes);
    }
});

test("only public landing metadata advertises the social card", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute(
        "content",
        "Subtotal",
    );
    const site = process.env.SUBTOTAL_EXPECTED_ORIGIN;
    const canonical = page.locator('link[rel="canonical"]');
    const ogUrl = page.locator('meta[property="og:url"]');
    const images = ['meta[property="og:image"]', 'meta[name="twitter:image"]'];
    const card = page.locator('meta[name="twitter:card"]');
    if (site) {
        await expect(canonical).toHaveAttribute("href", site);
        await expect(ogUrl).toHaveAttribute("content", site);
        for (const selector of images)
            await expect(page.locator(selector)).toHaveAttribute(
                "content",
                site + "/brand/share.png",
            );
        await expect(card).toHaveAttribute("content", "summary_large_image");
    } else {
        await expect(canonical).toHaveCount(0);
        await expect(ogUrl).toHaveCount(0);
        for (const selector of images)
            await expect(page.locator(selector)).toHaveCount(0);
        await expect(card).toHaveAttribute("content", "summary");
    }
    for (const [route, title] of [
        ["/app/settings", "Workspace"],
        ["/sign-in", "Sign in"],
        ["/ui", "Component preview"],
        ["/demo", "Interactive demo"],
    ]) {
        await page.goto(route);
        await expect(page).toHaveTitle(title + " | Subtotal");
        await expect(
            page.locator(
                'link[rel="canonical"], meta[property="og:url"], meta[property="og:image"], meta[name="twitter:image"]',
            ),
        ).toHaveCount(0);
        if (route !== "/demo")
            await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
                "content",
                /noindex/,
            );
    }
});
