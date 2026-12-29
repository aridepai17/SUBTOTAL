# Phase 26 · Release verification

**Decision on 30 December 2026 — Hold for staging.** No deployment authorized. Use this record alongside the [release procedure](../README.md#release-procedure) and [acceptance steps](../SUBTOTAL.md#acceptance). Record a new result on the PR for every candidate SHA.

## Local evidence

Node 24, pnpm 11.25.0, production Next.js server, headless Chromium on Linux, disposable IndexedDB and simulated provider. Browser defaults are 1280 × 720, light, unless overridden below or in the named spec. Unit and SQL checks have no viewport or theme. Paths below use tests/e2e unless marked unit. The existing 122 tests ran with two workers. The nine added journeys ran separately on loopback port 3126 with one worker and capture enabled. The standard suite uses port 3100.

| ID  | Required result                                        | Local observation and evidence                                                                                                                                                      |
| --- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T01 | Charge selection and Today agree with the sample       | July had three charges totaling $29.47. Today restored four and $45.47. Guest storage stayed empty. release.spec.ts                                                                 |
| T02 | Demo edits stay isolated                               | Edited Netflix in demo and returned to the guest Spotify row at $8.00. landing.spec.ts and ical.spec.ts. Verify hosted sync separately.                                             |
| T03 | One plan reconciles across screens                     | A custom monthly $11.99 plan produced one calendar charge, one list link, count one in Settings and Add in Insights. release.spec.ts, both themes at all four widths                |
| T04 | Independent edits survive concurrent saves             | Two additions and two edits reached revision four. A stale edit failed and retry preserved the snapshot. guest.spec.ts                                                              |
| T05 | Include day zero and 29 only                           | December 28 and January 26 included, January 27 excluded. unit/occurrences.test.ts                                                                                                  |
| T06 | Four charges share one marker                          | At 375 × 720, +3 opened four ordered links totaling $47.96. guest.spec.ts                                                                                                           |
| T07 | Price history survives a pause                         | July–September stayed $10.99, October–December $11.99, no January or February charges, March $11.99. unit/release.test.ts                                                           |
| T08 | No cancelled conversion fee or alert                   | Conversion omitted and warning list empty. unit/occurrences.test.ts and unit/agenda.test.ts                                                                                         |
| T09 | Stale restore approval cannot overwrite a later change | A second tab changed currency. Approval closed and a new review was required. backup.spec.ts                                                                                        |
| T10 | Reminders and personal data remain separate            | Three-day alarm in both exports. Private service excluded from sample. ical.spec.ts. Real client import pending.                                                                    |
| T11 | Only verified callbacks create sessions                | Fixture exercised Google, email, invalid exchange, mismatched user and replay. auth.spec.ts. Live providers pending.                                                                |
| T12 | Merge requires consent and retries safely              | Deferral, decline, duplicate handling and lost response exercised with the provider fixture. auth.spec.ts and unit/account.test.ts                                                  |
| T13 | Pending edits stay with their owner                    | Expired session and different identity produced zero foreign writes. auth.spec.ts                                                                                                   |
| T14 | Trends and savings leave data unchanged                | October $42.47, Prime plus Spotify $282.88, unchanged snapshot. insights.spec.ts                                                                                                    |
| T15 | Exit preserves guest data and handles failed deletion  | Fixture covered Back, multiple tabs, sign-out race and provider retry. auth.spec.ts. Hosted deletion and cross-owner checks pending.                                                |
| T16 | Controls stay reachable                                | Keyboard, reduced motion, 640 × 400 reflow and simulated keyboard passed. polish.spec.ts and controls.spec.ts. Physical devices, assistive technology and actual 200% zoom pending. |
| T17 | Failures have safe exits                               | Quota failure retained an exportable draft. Invalid restore preserved the list. Missing records and provider failures exposed recovery. guest, backup, shell and auth specs         |

The five migrations and exit, batch, ownership, website and competing-writer SQL checks passed in fresh PostgreSQL 17 and 19 clusters using a Node PostgreSQL client. The local environment lacked psql. Verify the exact shell runner in the database CI job.

## Visual evidence

The release suite produces 12 viewport captures for each of 375 × 812, 455 × 900, 851 × 738 and 1280 × 1080 in light and dark. Review the matching [design frames](design/README.md) first. The [Phase 25 notes](phase-25-motion.md) explain intentional differences. The one-plan detail, Add sheet, day overlay and combinations without a matching frame are inferred. Contact-sheet review is a first pass. It does not certify every overlay, hit target or device.

## Required staging record

Use disposable users A and B in separate profiles. Record candidate SHA, CI run, staging origin, project reference, timestamp, browser/device, theme, expected and observed results, and redacted evidence for each line. Never include tokens, cookies, email links, raw traces from real sessions or personal exports.

- [ ] Confirm both CI jobs on the exact candidate. Verify deployment protection and scoped callback settings. Record the previous compatible deployment and successful isolated backup restore.
- [ ] Complete Google denial and acceptance, email verification, invalid and reused callback checks on staging. Follow the [provider checklist](phase-20-setup.md#8-phase-20-acceptance-checklist).
- [ ] Decline import, then merge a duplicate explicitly. Simulate lost connectivity, expire A's session and sign in as B. Check isolation and resume A's queue only as A.
- [ ] Follow [account exit](phase-24-account-exit.md) with disposable A only. Check guest JSON restore, sign-out, Back, clear, verified deletion and B's unchanged data.
- [ ] Import sample and personal ICS into a disposable calendar. Verify alarms, dates, privacy and duplicate behavior on re-import.
- [ ] Test physical iOS and Android keyboards, screen reader announcements, 200% zoom and bottom controls. Review all remaining overlays, a cancelled trial and a long error in both themes.
- [ ] Obtain and record explicit production approval, operator and window. Hold on any unresolved data loss, isolation or callback failure.
