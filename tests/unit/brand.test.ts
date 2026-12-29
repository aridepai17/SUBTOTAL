import { expect, test } from "vitest";
import { landingMetadata } from "../../src/lib/brand";

test("social cards use one configured HTTPS origin", () => {
    const site = "https://subtotal.example";
    const meta = landingMetadata(site);
    expect(meta.alternates?.canonical).toBe(site);
    expect(meta.openGraph).toMatchObject({
        url: site,
        images: [{ url: site + "/brand/share.png", width: 1200, height: 630 }],
    });
    expect(meta.twitter).toMatchObject({
        card: "summary_large_image",
        images: meta.openGraph?.images,
    });
});

test.each([
    undefined,
    "http://localhost:3000",
    "https://localhost",
    "https://127.0.0.1",
    "https://[::1]",
    "https://a.example/path",
    "https://name:pass@a.example",
    "invalid",
])("omit absolute sharing links for %s", (value) => {
    const meta = landingMetadata(value);
    expect(meta.alternates).toBeUndefined();
    expect(meta.openGraph?.images).toBeUndefined();
    expect(meta.twitter).toMatchObject({ card: "summary" });
});
