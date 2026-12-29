# Phase 25 · Responsive motion checks

Run `pnpm build` then `SUBTOTAL_CAPTURE=1 pnpm exec playwright test polish.spec.ts --workers=1`. Compare the viewport and full-page PNGs in `test-results` with the matching names in `docs/design/frames` before running another suite. The automated checks assert geometry and interaction. Screenshot comparison is manual.

## Reference review

- Landing dark uses July 2026. Light and mobile use the sample clock. Compare the header, hero and preview at the frame widths. Dark surfaces retain the requested pure black.
- Sign-in retains its split composition with the current account copy and black illustration panel. Settings includes the later account and backup controls.
- Empty Calendar, Subscriptions and Insights use the current empty states. Calendar hides zero summaries. The 851px captures use a single Spotify plan, so Insights shows a charge where the early drawing showed an empty state.
- Full-page images can show fixed navigation partway down the document. Use the viewport images and interactive scrolling to evaluate overlap.

## Additional layouts inferred from the app

Test both color schemes at 320, 375, 455, 640, 851 and 1280 CSS pixels. The 640 × 400 viewport approximates the available space at 200% zoom on a 1280 × 800 screen. August 2026 exercises six calendar rows. The narrow detail case uses a long name and a large INR price.

## Device checks before release

1. At actual 200% browser zoom, tab through the summary, calendar, list and details. Go Back and verify the originating link retains focus. Check the last row above the floating Add button.
2. On iOS Safari and Android Chrome, open Add from the header and a day. Focus the price and notes, rotate, then dismiss the keyboard. Check Save and the discard prompt. Repeat with Edit and a long validation error. The automated resize simulates a keyboard and cannot reproduce OS panning.
3. With reduced motion enabled, switch periods, expand an FAQ and open a dialog. Check the selected state and focus without sliding, rotating or scaling. With motion enabled, reverse each interaction quickly and verify the final choice.
4. Check a cancelled trial, import, recovery and confirmation overlays in both themes. Verify text wrapping, touch targets and safe areas on hardware.
