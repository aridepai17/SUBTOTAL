# Phase 0 · Visual baseline

Open [the gallery](index.html) locally. Select a capture and switch between fit and native width. The viewing area may scroll. A shrunken image cannot verify reflow. The [manifest](frames.json) preserves the original ZIP paths, dimensions and SHA-256 digests. Keep these source files out of the runtime asset bundle.

## Comparison protocol

Capture at 100% zoom, device scale 1, bundled fonts loaded, transitions settled, and full-page mode plus an ordinary viewport screenshot. Use the viewport capture for fixed navigation. Do both themes. Heights below are proposed viewport heights. The SVG heights describe exported pages and must not become CSS heights.

| Viewport | Observed | Inferred checks |
|---|---|---|
| 375 × 812 | No matching export | Reflow the 455px landing. Test all routes, four bottom tabs, seven columns, keyboard and sheet actions. No body overflow. |
| 455 × 900 | Dark landing | Match stacked hero, menu strip, compact demo, FAQ and footer. Infer inner pages and light theme. |
| 851 × 738 | Dark one-plan Calendar, list and Insights | Preserve stacked totals and compact nav. Check final row with scroll. Infer other routes and light theme. |
| 1280 × 1080 | Both landing themes and five dark inner views | Compare 80px app gutters, 60/40 calendar, sign-in halves and 720px Settings. Infer light inner views. |

## Route coverage

Each code points to the corresponding section in [SUBTOTAL.md](../../SUBTOTAL.md). Uncaptured states use the written requirements. All transitions and durations are proposals.

| Route | Evidence | Inferred or revised |
|---|---|---|
| / | L · landing-dark, landing-light, landing-mobile | Scroll, hover, active selection and returning member actions |
| /sign-in | A · sign-in | Dark panel correction, Google branding, mobile, email sent and errors |
| /auth/callback | A1 · written only | Verification, safe redirect and failure. No simulated login |
| /app | C · calendar-empty, calendar-tablet | Multi-charge, trial alert, offline, revised empty and upcoming |
| /app/subscriptions | S · list-empty, list-tablet | Bulk, filtering, no matches, mobile and overflow actions |
| /app/subscriptions/[id] | D · written only | All detail, lifecycle, price history and payment views |
| /app/insights | I · insights-empty, insights-tablet | Full charts, range switch, selection and savings |
| /app/settings | P · settings | Guest, pending, accurate count, deletion and errors |
| Unknown route or unavailable record | E · written only | Recovery and missing plan |

O1 add/edit, O2 day, O3 cancellation, O4 help, O5 calendar file, O6 backup and O7 first sync are all written-only. Use the Overlays section for focus, sheet and dismissal behavior.

## Clock rules

- Use demo.json for Dec 27 and browse back to July without changing today. The six-month total is $245.82. The July capture is a layout reference where historic amounts differ. The December trial converts on Jan 2.
- Use single.json for Dec 28. The sole Spotify charge is due today. The 30-day interval ends before Jan 27. Never combine the tablet record with the demo.
- Layout-only frames do not supply a third fixture. Empty means zero plans. The mobile marketing capture has its own date labels, so compare its geometry and use computed values for assertions.
- Prices use integer US cents. Anchor means first known charge. Prime is already active, while the trial begins billing at conversion. The fixture checker is limited to these examples and does not implement production recurrence.

## Verify

From the project root run `node tests/reference.mjs` with Node 24. No packages are required. If a digest fails, compare the original ZIP entry before changing the manifest. For a missing route, document its evidence and inferred states. For a total mismatch, inspect the clock, active status and historical prices before accepting a new expectation.

Then open the gallery. Check July versus December, the one-plan tablet and the empty desktop Calendar. Match by state before comparing pixels. Phase 0 verifies the references only. Screenshots of a running implementation come later.
