# Subtotal brand assets

The in-app receipt uses the current theme. The tab and home-screen icons use a black receipt on Subtotal green (#8CFF98) in both themes. The 16px drawing uses two heavier strokes to stay legible. The maskable launcher includes extra space for circular crops.

| Asset                             | Use                                                      |
| --------------------------------- | -------------------------------------------------------- |
| `src/app/favicon.ico`             | 16, 32 and 48px browser frames                           |
| `public/brand/180.png`            | Apple touch icon                                         |
| `public/brand/192.png`, `512.png` | Standard launcher icons                                  |
| `public/brand/maskable.png`       | 512px adaptive launcher icon                             |
| `public/brand/share.png`          | 1200 by 630 Open Graph and X card with fictional charges |

## Regenerate

The images are committed. A normal build needs no browser. To update the artwork, install the existing development dependencies and run these commands from the repository root.

```sh
pnpm exec playwright install chromium
node scripts/brand.mjs
git diff --stat
```

The script reads the SVG path from ReceiptMark.tsx, draws the small-size variant separately and renders local DM Sans in Chromium. Review the small icon and social card after changing the mark or copy. Rendered PNG bytes can vary by platform.

## Verify a deployment

Set `SUBTOTAL_ORIGIN` to the exact HTTPS site origin without a trailing slash, path or query **before building**. Keep the same value at runtime for auth. Rebuild after changing domains. The landing page is prerendered. A runtime-only override cannot change its sharing URLs.

For local checks, use a disposable build with a reserved example origin. Do not deploy this example.

```sh
SUBTOTAL_ORIGIN=https://subtotal.example pnpm build
SUBTOTAL_EXPECTED_ORIGIN=https://subtotal.example pnpm exec playwright test tests/e2e/brand.spec.ts --workers=1
pnpm build
pnpm exec playwright test tests/e2e/brand.spec.ts --workers=1
```

The test's independent `SUBTOTAL_EXPECTED_ORIGIN` must match the build origin. With it set, missing or incorrect canonical, Open Graph URL and sharing-image tags fail the test. Leave it unset for the local build, which must expose only text sharing metadata. Release verification runs both cases.

Inspect the deployed home page's canonical, og:url, og:image and twitter:image tags. Confirm both image links resolve to the same publicly accessible PNG on that deployment. A preview protected by login may block crawlers. Recheck cached cards after changing the domain or artwork.

The manifest launches `/app` and uses black as the startup color. It does not install an offline cache or register push notifications. Verify launcher crops on physical iOS and Android devices. The workspace, sign-in and component preview request no indexing. These directives do not control access.
