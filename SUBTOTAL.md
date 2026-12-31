# Subtotal · Functional requirements and build guide

**28 December 2026 · Revision 1 · Advaith R Pai**

A person should be able to open Subtotal, see the next renewal, find out how much it costs and decide what to do before the charge. The first useful action must work without an account.

| Project checkpoint | State |
|---|---|
| Target | Responsive subscription tracker, free to use, manual entry, optional sync |
| References reviewed | 11 supplied SVGs, shared design review and linked inner-page brief |
| Build status | Phase 23 implemented. Live provider and second-device checks pending. |
| Start here | Follow the [Phase 20 setup guide](docs/phase-20-setup.md) and the [Phase 21 handoff](#phase-21-handoff) before rollout. |
| Development | macOS, zsh, fnm, Node 24, pnpm, TypeScript, Git and small PRs |

[Journey](#journey) · [Evidence](#evidence) · [Routes](#routes) · [Design](#design) · [Movement](#movement) · [Screens](#screens) · [Overlays](#overlays) · [Billing](#billing) · [Fixtures](#fixtures) · [Engineering](#engineering) · [Tracker](#tracker) · [Phase briefs](#phase-briefs) · [Acceptance](#acceptance) · [Handoff](#handoff)

## Journey

### First visit through the first useful result

1. **Arrive at /**. The visitor sees the receipt mark, Subtotal wordmark, two-line headline and a real interactive calendar labelled Sample data. The signed-out visitor can try the demo, scroll to an explanation or sign in. No permission prompt appears.
2. **Understand a charge.** Select the 31st. The iCloud+ row stands out and the amount is visible. Switch to Next 30 days. December and January charges appear together in date order. Selecting the trial help link explains who actually stops billing.
3. **Try it safely.** Take it for a spin opens the app with a disposable copy of the example plans. A banner explains that changes belong to this example. Edit a price, switch to Insights and return. The demo edit remains within that session.
4. **Start a personal list.** Start my own list exits the demo. Restore any existing personal workspace. If empty, show a blank calendar, Add your first subscription and Import backup. Never copy the six examples to a personal account by default.
5. **Add one real plan.** Press Add, search Spotify, choose its blue tile, enter 11.99 USD monthly, select 28 December and choose Entertainment. The preview states the next charge. Save once. The dialog closes after persistence, focus returns and Undo appears.
6. **See the result.** With the clock set to 28 December before day-end, the 28th shows the tile, the row says Today, and the yellow summary reads $11.99. Settings counts 1 subscription. The list projects $143.88 per year. Insights explains why a trend needs another month.
7. **Set a reminder.** Choose three days in Settings, export upcoming dates and import the file into a calendar app. Subtotal explains that a reminder already in the past may not fire. Changing the plan later requires a fresh export.
8. **Return later.** Reopening the same browser as a guest restores this list. Yesterday’s scheduled charge now counts toward the elapsed total. The next monthly event appears on 28 January. No bank transaction has been verified.
9. **Move to another device.** Sign in from Settings. Complete Google or email verification. Review the browser list, choose what to add and wait for a successful sync. Signing into the same account elsewhere retrieves the cloud list. Declining migration leaves the guest copy separate.
10. **Review and act.** Open Spotify, schedule a price increase and verify earlier payments stay unchanged. Try the savings calculator. To stop a renewal, follow the provider instructions, then record the end date in Subtotal. The next forecast changes while past payments remain.
11. **Leave or start again.** Export a backup, sign out and return to the separate guest workspace. Later, import that backup with a preview, clear only the current list, or explicitly delete the verified account. Closing the tab never acts as a delete command.

### Other entry points

| Entry | First decision | Where the user ends up |
|---|---|---|
| Returning guest selects Open the app | Read local workspace after hydration | Calendar with their list, even if the demo was previously explored |
| Returning member opens a bookmarked detail | Verify session and ownership first | Matching plan, sign-in for an expired session, or neutral unavailable screen |
| Visitor already has a backup | Open app, Import backup, preview and approve | Restored Calendar or unchanged empty state on cancel |
| Person follows expired email link | Explain expiry, offer another email | Sign-in with address editable |
| Person only wants to explore | Use public demo or sandbox | Leave without creating a personal plan |
| Member loses connectivity | Show last known data and pending changes | Reconcile on reconnect, or ask about conflicts |

## Evidence

Design sources are the supplied **subtotal (7).zip**, [shared Claude review](https://claude.ai/share/cd181732-e867-4f03-8fe0-56f36d3dc143) and [inner pages brief](https://claude.ai/artifact/SwEgWni5HqGTgbThbiCA7b). The [Figma file](https://www.figma.com/design/ScdySL0iRgqBZVfvewPcb8/subtotal?node-id=0-1) and [calendar inspiration](https://github.com/sachigoyal/calendar) are pointers. This guide uses the exported frames and written requirements. It makes no claim to have inspected their underlying components or source code.

**How to read this guide.** The inventory records observed visuals. The brief supplies missing screens and flows. Later written fixes override old preview states. Remaining behavior, routes beyond the brief, breakpoints, timing, persistence choices and file paths are proposed build decisions. The SVGs contain outlined letters, so the typeface is an approximation. Static frames cannot establish easing or duration.

| SVG in the ZIP | Size | Use it to inspect |
|---|---|---|
| Subscription Tracker -.svg | 1280 × 5394 | Dark landing, July history, arrows, opened FAQ rows |
| Subscription Tracker --1.svg | 1280 × 5394 | Light landing, December split, green hero, white sections |
| subtotal.svg | 455 × 6014 | Mobile landing, returning CTA, stacked demo, closed FAQ |
| Subscription Tracker -/sign-in.svg | 1280 × 1080 | Split sign-in, three tilted date tiles, centred form |
| Subscription Tracker -/app.svg | 1280 × 1080 | Desktop calendar, outlined days and empty actions |
| Subscription Tracker -/app/subscriptions.svg | 1280 × 1080 | Empty list panel with add and import |
| Subscription Tracker -/app/insights.svg | 1280 × 1080 | Low-history state and spacing |
| Subscription Tracker -/app/settings.svg | 1280 × 1392 | Narrow settings groups, preferences, backup, danger actions |
| subtotal-1.svg | 851 × 738 | One Spotify row, filter counts, selection and bottom tabs |
| subtotal-2.svg | 851 × 1108 | Stacked Calendar, $11.99 due today, compact navigation |
| subtotal-3.svg | 851 × 738 | Revised Insights prompt with Add subscription |

### Decisions that resolve conflicting captures

- July is a browsed month. Open to the current sample month. Keep both arrows functional within demo bounds. The personal calendar has no demo limit.
- The December 27 and 28 examples are separate clocks. Keep the six-plan fixture and the one-plan tablet fixture separate. Derive days remaining from the clock.
- Use the latest written changes for dark sign-in, branded Google button, empty Calendar and Insights actions. Remove simulation language and any fake production login.
- Keep the green active tab on dark surfaces and the ink tab on light surfaces. Keep one accessible Add action visible at each width. The 851px frame shows two and a navigation bar over calendar content. Reserve space and collapse the duplicate.
- Keep the first FAQ open on desktop and all closed on compact screens initially. The fully expanded export is useful for reviewing copy.
- The detail screen, populated Insights, overlays, compact sign-in and most light app states come from the brief. Validate these first during implementation.

## Routes

| ID | URL | Main action and exit |
|---|---|---|
| L | / | Try demo, open personal list, jump to a section or sign in |
| A | /sign-in | Choose Google, email or guest. Logo returns home |
| A1 | /auth/callback | Verify and redirect. Never a navigation item |
| C | /app | Calendar, upcoming, select day, add, export |
| S | /app/subscriptions | Search, filter, sort, select, manage |
| D | /app/subscriptions/[id] | Inspect, edit, pause, cancel, restart, delete |
| I | /app/insights | Explore spend, changes and possible savings |
| P | /app/settings | Identity, display, reminders, backup, reset, delete |
| E | Unknown route or unavailable record | Explain briefly and offer Calendar or All subscriptions |

**Navigation contract.** The app logo goes to Calendar. Desktop has Calendar, Subscriptions, Insights, Add, theme and an avatar menu with Settings and Sign out. Guests get Settings and Sign in. Detail keeps Subscriptions active. Compact navigation has Calendar, Subscriptions, Insights and Settings below the content. Mark the current destination with aria-current. Keep theme and add reachable without opening a menu.

Use query state for shareable non-sensitive view choices such as `?month=2026-12&view=upcoming` or `?range=12`. Keep the search string, draft contents and selected IDs out of URLs and logs. Restore filters, scroll position and the triggering row on Back. Direct detail entries fall back to All subscriptions. Reject invalid months and arbitrary external return destinations.

## Design

### Construct the visual system

1. Start with semantic CSS variables. Use a 2px solid outline, 4–6px radius, flat fills and a hard lower-right offset. Preserve the square receipt symbol and bold wordmark. Rebuild content with semantic HTML. A page-sized SVG would remove all interactive states.
2. Use the 8px scale for outer spacing and 4px steps for small adjustments. At 1280px centre 1120px of app content with 80px gutters. The landing navigation is wider, with roughly 48px gutters. Centre its calendar at about 960px. Keep Settings at 720px and sign-in fields at 380px.
3. Start with locally hosted DM Sans or a close geometric sans. Try 76–80px desktop hero, 36–40px phone hero, 48–56px section headings, 32–36px page titles, 16–18px body and 14px labels. Use heavy weight and tight tracking on titles. Set tabular numerals on money. Give highlighted text at least 8px bottom clearance for descenders.
4. Use local service marks and a distinct short monogram fallback. Service colour belongs on the tile and chart key. A red Netflix tile alone never indicates a destructive action. Pair symbols with names, dates and status text.
5. Use actual buttons for actions and links for destinations. Static totals have an outline only. Pressable objects have a 4px shadow or 2px for small items. Keep the Google control in its provider treatment.

| Role | Light | Dark |
|---|---|---|
| Canvas / card | #FFFFFF / #FFFFFF | #000000 / #000000 |
| Text and main outlines | #12100E | #FFFFFF |
| Secondary copy | #2B3A2D | #AAAAAA |
| Brand and current selection | #8CFF98 with ink | #8CFF98 with ink |
| Attention / danger | #FFD23F / #FF6B6B with ink | Same bright fills with ink |
| Hard shadow | #12100E | #3F7A47 |
| Hero | Green ground, ink highlight with green type | Pure black ground, green highlight with black type |

Service keys are Netflix #FF6B6B, Spotify #62C6FF, Figma #FF9F5A, iCloud+ #FF9AD5, Duolingo #3FD0C9 and Prime #E6C79C.

### Responsive construction

| Width | Shell and columns | Calendar and lists |
|---|---|---|
| 1024px and wider | Top tabs, 74px header, 24px column gap | Calendar about 58–60%, summary remainder. Table rows and centred dialogs |
| 768–1023px | 66px top bar, 24px gutters, bottom navigation | Summary first, full-width grid, then rows. Retain table while it fits |
| Below 768px | 16px gutters, labelled bottom tabs, floating Add above safe area | One tile and overflow count per day. Stacked rows and bottom sheets |
| 320–374px | Reduce internal calendar padding and gaps first | Keep seven equal columns. Provide equivalent large targets in the agenda |

Use CSS grid with seven minmax(0,1fr) columns. Avoid nested padding that makes seven 44px targets impossible at 375px. Allow the grid to extend into gutters at narrow widths. Keep list actions at least 44px square. Reserve bottom padding for navigation, floating control and safe-area inset. Test the final week, last row and keyboard-open save button. Keep scrolling local to charts and chip strips when needed.

### Components to build once

| Component family | Variants and contract |
|---|---|
| Button, IconButton, Link | Primary, secondary, danger, text, busy, disabled. Accessible names for icon-only controls |
| Field, DateField, MoneyInput, Select, Segments, Switch | Visible label, description, inline validation, disabled and focus. Preserve raw amount during editing |
| ServiceTile, PlanRow, Status, Money | Same identity, currency formatting and status across all surfaces |
| MonthGrid, DayCell, Agenda, TotalPair | Accept a date range and computed events. No separate recurrence logic in marketing |
| Banner, EmptyState, Skeleton, ErrorPanel, Toast | Recovery next to the failure. Toast announces success and offers Undo where safe |
| ResponsiveDialog, Confirm, Menu | Shared focus handling, keyboard dismissal, scroll lock, nested return and destructive confirmation |
| SpendBars, CategoryBars, PriceSteps | Numeric labels, text equivalent, keyboard selections and no colour-only comparisons |

## Movement

The following timings are proposed. Make each movement explain a state change.

| Trigger | Visual sequence | End state and interruption |
|---|---|---|
| Hover, press, release | Lift 1px over 100ms. On press move toward the shadow by 4px and remove it over 70ms | Restore on release or pointer cancel. Keep a separate focus ring |
| Landing section jump | Scroll to heading with header offset over roughly 300ms | Move focus to heading. Stop on manual scroll |
| FAQ toggle | Rotate the inner plus 45 degrees and expand the answer over 180ms | Outer square stays still. Update expanded state and support immediate reversal |
| Month arrow | Fade and shift incoming grid 12px from the chosen direction over 160ms | Calendar, list and totals update together. Last requested month wins |
| Month / upcoming switch | Move selection fill in 140ms, crossfade rows | Keep tab focus. Restore previous browsed month on return |
| Day selection | Outline selected cell and tint matching rows for 150ms | Today marker stays visible. Escape clears selection |
| Route change | Persist shell, fade content in from 6px below over 160ms | Focus main heading on forward navigation. Restore row on Back |
| Dialog or sheet | Fade backdrop and scale dialog from .98 over 160ms. Sheet rises over 220ms | Focus first field or safe action. Trap focus, lock background, restore on close |
| Save | Disable submit immediately, show progress, close after committed write | Refresh all derived surfaces and announce result. Keep draft and error on failure |
| Chart selection | Emphasise selected bar and reveal ledger below over 150ms | Retain readable values during change. Arrow keys move between months |
| Theme change | Swap semantic tokens together without animated layout | Apply before first paint. Use device appearance on load until Light or Dark is saved |

Prefer ease-out for entry and ease-in for exit. With reduced motion, remove translation, scaling, rotation, smooth scrolling and shimmer. Keep final visual feedback, status announcements and keyboard focus. A dirty form asks before discarding on Escape, backdrop, swipe or Back. Close only the topmost layer.

## Screens

### L · Public landing page

Build from top to bottom. At 1280px the hero and calendar occupy roughly the first 1260px. Preserve the full-width horizontal rules between large sections. At 455px the two-column sections collapse in reading order.

1. **Navigation.** Wordmark left, The calendar, Why bother, Privacy and FAQ centrally, then Sign in, theme and the main CTA. Map to #calendar, #features, #privacy and #faq. On mobile place links in a second strip, with wrapping or a compact menu at 375px. A returning visitor gets Open the app. Signed-in visitors can reach the account menu.
2. **Hero.** Centre “Catch every charge” above the highlighted “before it catches you.” Place the short example, primary demo action, secondary See what it does and the free/guest/sync note underneath. See what it does scrolls to the demo. Returning users can open their own list directly. Do not display a personal balance here.
3. **Interactive demo.** Draw a titled bar with Sample data badge, then the calendar and right-hand ledger. Change month to update the title, totals and charges. On a past month show one elapsed total. Today returns to the demo clock. Selecting a day spotlights its rows, selecting again clears it. Next 30 days stays relative to today. No click here writes to a personal list.
4. **Why bother.** Badge and bold introduction, then three aligned text/visual pairs separated by rules. First show monthly, yearly and trial tiles. Second show the earliest three upcoming rows and a remaining-count row with their combined amount. Expand to see the rest. Third show six equal-width stacked bars, amounts, service key and dated price changes. Reuse the real event calculations.
5. **Privacy.** Four icon-led explanations cover guest persistence, optional account sync and deletion, manual entry without bank access and bundled logos. Below, a bordered backup strip warns about browser clearing. Export and Import open the personal workspace backup flow with explicit destination. Never export demo data as the visitor’s backup.
6. **FAQ.** Left heading, right accordion. Cover pricing, adding plans, sign-in, storage, cycles, reminders and historic prices. Explain that only calendar-file alerts are provided. Each answer has its own toggle and can be closed. Copy must agree with Settings.
7. **Footer.** Close with a primary action, range note for the sample, rule, wordmark and year. The range note follows the demo dataset. The visitor can return to the calendar without losing selected demo state.

### A · Sign-in and callback

- Desktop splits evenly. Put the mark at upper left, the sync pitch near centre, three slightly tilted tiles for 12, 16 and 31 below it, and the free-use note near the bottom. The dark variant uses pure black on both halves with green emphasis. Phone shows logo, theme and form only.
- Form order is heading, optionality note, official Google button, thin divider, labelled email, send-link action, Continue as guest, storage disclosure. Keep email editable after failure. Invalid input stays inline and focuses the field.
- **Email.** Trim, validate, send once, then show the entered email, resend countdown and Change email. Respect the provider cooldown. Reopening a used or expired link offers a fresh request. A sent email never creates a logged-in state.
- **Google.** Hand off to the provider. On denial or error return to the form, restore the intended internal destination and offer retry or guest access. Use the unmodified provider mark.
- **A1.** Exchange the returned code on the server using the configured Supabase flow. Reject missing, replayed and invalid credentials. Remove callback parameters by redirecting. A verified session loads the account and then O7 if needed. If cloud loading fails, show retry before allowing any merge. No query flag can manufacture a session.
- Guest opens the local list. Preserve an existing guest draft on a cancelled login. When starting sign-in from a sandbox, explain that examples will stay out of the account.

### C · Calendar home

**Reading order.** Heading, optional workspace banner, expiring trial banner, grid and summary, charge rows. At compact widths place the segment switch and totals above the grid. The ledger follows beneath. For a trial ending within seven days show the plan, countdown, future rate and Review linking to D. Sort multiple trials by end date and allow expansion.

| Interaction | Required response |
|---|---|
| Previous / next | Move exactly one calendar month including year boundaries. Clear a stale day selection. If upcoming is active, return to the selected month view |
| Today | Return to the current month and focus today. Do not open a modal automatically |
| Select a date | Open O2, even for an empty day. On keyboard use arrows for days, vertical arrows for weeks, Enter or Space to open |
| Select a charge row | Open D and preserve month and scroll position |
| Next 30 days | Show count, sum, ordered rows, trial conversion marker and O5. Clicking a future date can jump to that month |
| Change a plan | Recompute banner, cells, totals, upcoming, detail and insights from the same committed snapshot |
| Start my own list | Discard disposable edits after a warning if changed. Restore guest or verified account context |

Use muted placeholder slots outside the month. Today is filled, selected has a ring, upcoming has a yellow dot, elapsed has a text equivalent. Multiple charges collapse to one tile and +N when crowded. A date’s accessible name contains full date, count and total.

**States.** While loading reserve grid height. With zero records keep an empty grid, remove zero totals and legend, and offer Add, Import and Load sample data. For an empty month with other plans show No charges this month and the next scheduled date. When paused plans are all that remain, link to the paused filter. A read error displays retry without treating stored data as empty.

### S · Subscriptions

1. Header contains the annual and monthly equivalent of all active paid plans and an add action. Label trial exclusion. Search affects visible rows. Label the summary as all active plans to prevent confusing filtered spend with total spend.
2. Search trims and ignores case. Apply category and query first, calculate counts per status, then apply the status chip. Chips are All, Active, Trial, Paused and Cancelled. Clear search removes text. Reset filters removes all constraints.
3. Default sort is next charge ascending with missing dates last. Price sort compares monthly equivalents with a label explaining the basis. Name sort uses locale ordering. Break ties by name then stable ID.
4. Table order is checkbox, service, category, cycle, next date, price per cycle, status and menu. On small screens keep service and next date left, amount and cadence right, accessible overflow and selection. Activating the row opens D. Checkbox and menu must never navigate.
5. Active uses an outline, Trial yellow, Paused a dashed edge, Cancelled a struck price and explicit label. Menus reflect the available transition. Scheduled cancellation shows its end date until effective.
6. Select-all covers visible results only. When filters change, clear hidden selections and announce the count. Bulk pause previews eligible records. Bulk deletion names the number affected and warns about history. Require confirmation and apply atomically.
7. Empty workspace offers add and import. Zero matches keeps the toolbar. A missing remote record disappears on refresh with an explanation.

### D · Subscription detail

- Back returns to the originating view. Always provide All subscriptions. Display large tile, name, status and inline actions. On mobile wrap actions under the title.
- Summary shows next date and amount, annual equivalent and scheduled spend since the first recorded date. For a trial show conversion date and rate. For annual plans show monthly equivalent plus the actual annual payment.
- **Price history** draws a step at each effective date with an adjacent dated list. Add price change opens O1 in price mode. Future changes are marked scheduled. An earlier correction previews the affected periods and requires explicit confirmation.
- **Payments** lists elapsed occurrences newest first with their historical amount. Explain they are estimates. Do not fabricate events before the first known billing date. Show an empty explanation on a new trial.
- **Details** contains cycle, original billing day, category, optional payment nickname, website and notes. Use plain text for notes, validate external links, and never collect card numbers. Keep How to cancel separate from Delete from Subtotal.
- **Pause** confirms that the provider may still charge. Suppress future events until Resume. Resume previews the next eligible date. Restart after cancellation requires a new start date and price. Preserve all earlier periods. **Delete** removes this record and its history after confirmation. Return to S and recompute totals.
- If the plan disappears while open, close the editor safely, retain unsaved text for copying and offer return to S. Do not create a new record on stale save.

### I · Insights

1. Default to the latest six calendar months including the current month. Switch to 12 without losing the selected month if still in range. Show average, range total and projected annual rate. Label this month’s future portion as scheduled.
2. Stack a bar per month using event amounts. Place value above, month below and service key underneath. Select by pointer or keyboard to expose the dated rows that sum to the bar. Provide the same amounts in a table for assistive technology.
3. Show category bars using current monthly equivalents. Label the basis clearly because an annual plan appears once on Calendar. Put uncategorised plans in Other. The biggest category sets the maximum bar length.
4. Build What changed from effective events. Show additions, increases, decreases, pauses, restarts and cancellations in date order. Do not infer price changes from months of different lengths.
5. What if starts with no checks. Selecting Spotify and Prime previews $282.88 per year saved at current prices. Deselecting restores the amount. No plan or account is changed. Reset on leaving this view.
6. If fewer than two months have scheduled charges through the current month, show the low-history panel with Add subscription. Offer the demo only for an empty workspace. Unknown earlier months have a dash, known empty months have zero. Allow horizontal scrolling only inside the chart.

### P · Settings and exit paths

| Group | Contract |
|---|---|
| Account | Guest sync invitation or verified email, last successful sync, pending status and Sign out. Never show a fabricated timestamp |
| Preferences | Currency, date format with example, Sunday/Monday start and a Light/Dark toggle. Apply immediately and roll back on write failure |
| Reminders | Default two days. Show selected lead, file export and re-export warning. Reuse this preference in the landing preview |
| Backup | Shared record count including archived statuses, correct singular, last export initiated locally, JSON export/import and demo entry |
| Danger zone | Red border. Distinct clear-list and signed-in account deletion actions with distinct explanations |

**Sign out.** Flush pending edits first or offer export and explicit discard. End the session, purge account-scoped caches, dismiss open account views in other tabs and restore the isolated guest list. Back must never reveal the old member’s data.

**Clear list.** Show owner context, count and loss of history, offer export and require confirmation. Clear only the current workspace. Retain preferences and account. A failure leaves the original data visible. An empty account must not automatically re-import the old guest list.

**Delete account.** Require recent authentication, explain synced data removal and any separate local copies, offer export, require typing DELETE and confirm once. Use a server-only operation with resumable cleanup. Prevent further writes during deletion. On complete removal revoke access, clear account caches and return home. On partial failure show pending or retry status. Existing provider subscriptions, downloaded backups and imported calendar events remain independent.

## Overlays

These seven workflows share one accessible container. Desktop dialogs centre at roughly 480–600px wide. Compact sheets cap at 90dvh with scrolling content and pinned controls above the keyboard. Provide a visible close button and Escape. Keep unsaved form state on child dialog return. Simple confirmations reuse this container.

### O1 · Add, edit or change price

1. Open from the shell, empty state or a selected date. Step one searches bundled presets and allows a custom name, letter tile and colour. Selecting a tile advances. Back preserves draft data.
2. Step two captures price, currency, Weekly / Monthly / Quarterly / Yearly, first known billing date or next date, trial toggle, category and optional details. A date chosen in O2 is prefilled. Show the short-month rule on days 29–31.
3. Trial mode replaces the first charge with the trial conversion date and price afterwards. Show a live sentence with the next actual date, amount and cadence. A conversion on the selected date generates one charge.
4. Require trimmed name, valid date, supported cadence and positive recurring amount with valid precision. Trial period is free. Permit past starts for known history with a preview. Warn on matching service, cycle and billing date. Allow distinct accounts after explicit confirmation.
5. Edit opens the populated form directly. A changed amount requires an effective date. Changing cadence or billing day starts a new schedule segment. Preview the last old and first new charges. Saving a name alone leaves prices untouched.
6. Submit once with a stable operation ID. On failure keep values and focus the first issue. On success update all views and show Undo for a new record. Undo removes only that unchanged creation. If someone has edited it since, show the latest version before deletion.

### O2 · Day detail

Show weekday and full date, all charges sorted by service, daily total and Add on this date. An empty day still supports Add. On compact screens start at half-height and expand for long lists. Open a row to D. Returning restores that date. If adding from a past day, explain historical totals before saving.

### O3 · Mark as cancelled

State the service name and that this action only changes tracking. Ask for the first day without billing. Preview the last included and first excluded renewals. Help opens O4. Keep it closes without saving. Confirmation creates a dated end boundary. Warn before removing previously elapsed charges. Exclude the trial conversion if cancellation takes effect that day.

### O4 · How to cancel

Show provider-specific steps only when maintained and verified. Otherwise direct users to the provider’s billing or account settings. Open a trusted external page in another tab. On return, “I’ve cancelled it” opens O3 with the draft preserved. Opening an external site alone changes no tracker state.

### O5 · Add to calendar

Choose all eligible plans or a subset, show the date window, count and lead days. Proposed default is the next 30 days, with a 12-month option for annual renewals. Disable download on zero events. Display the first reminder date as a preview. Generate locally. Explain that downloaded events do not update automatically and a second import may duplicate earlier entries. Never claim a calendar accepted the file merely because the download began.

### O6 · Import backup

Choose or drop a JSON file. Validate version, data types, currency, dates, IDs and history ordering before mutation. Show counts for new, identical, conflicting and invalid records. Block unsupported files with a reason. Merge defaults to skipping identical items. Resolve differing versions side by side. Replace requires a second confirmation and an export opportunity. Recheck the destination revision at commit. If it changed, refresh the preview. Restore in one transaction or leave the old list untouched.

### O7 · Merge browser list after verified sign-in

Read both lists before rendering. Name the destination account and show the local count. Offer Add them to my account or Keep my account list only. Keep the browser copy by default and explain it remains visible to other users of this browser. Upload only after consent. Match by stable origin ID, then warn on similar names and schedules. Choose local, account or both per conflict. Store the completed decision against this account and guest revision. Retries cannot duplicate records. A closed prompt defers migration and leaves the cloud list unchanged.

## Billing

### A single source for every amount

Subtotal has no bank feed. Use “Paid so far” with a nearby explanation that elapsed payments are assumed from the schedule. Today remains due until the next local date. If payment verification is added later, model it explicitly. Never describe an inferred payment as bank-confirmed.

| Display | Calculation |
|---|---|
| Paid so far | Selected month events strictly earlier than today |
| Still to come | Selected month events on or after today, including trials converting in that month |
| Month total | Sum of both buckets. A past month is fully elapsed and a future month fully scheduled |
| Next 30 days | Today inclusive through today + 30 calendar days exclusive. Never anchor this to a browsed month |
| Annual equivalent | Sum current paid active rates × 52 weekly, × 12 monthly, × 4 quarterly or × 1 annual. Exclude unconverted trials, paused and ended plans |
| Monthly equivalent | Annual equivalent divided by 12. Round once at display time |
| Range total and mean | Sum scheduled monthly events, divide by known months including genuine zero months. Label incomplete coverage |
| Savings preview | Sum selected active annual equivalents. Display as a rate estimate without implying a refund |

**Currency decision.** Start with one currency per workspace, initially USD for the example. Offer USD, EUR, JPY, GBP, CNY, CHF, AUD, CAD, HKD, SGD and INR for a new personal list. The first ten follow the [BIS April 2025 foreign exchange turnover survey](https://www.bis.org/statistics/rpfx25_fx.htm), a proxy for international coverage. Use ISO codes in selectors to distinguish dollar currencies. Parse with `priceInput(workspace.currency)`. JPY accepts whole yen only. Other supported currencies accept up to two decimal places with a comma or period and no grouping separators. Use integer minor units and currency-specific precision. Lock currency while records exist, explain why, and never reinterpret dollars as rupees. Require a matching currency for merge. A confirmed replacement can adopt the backup currency. Mixed-currency exchange rates are deferred.

### Generate occurrences

1. Read the owner’s calendar date in the workspace timezone. Use date-only YYYY-MM-DD values for billing. Use timestamps for audit and sync. Refresh at local midnight and when a tab becomes visible.
2. Find schedule segments intersecting the requested interval. The original anchor date is the earliest known payable occurrence. If only the next date is known, start there. Trial conversion becomes the first payable anchor.
3. For weekly billing add 7 × index calendar days. For the other cycles advance the original month by 1, 3 or 12 times the index. Use the smaller of the original day and the target month’s length. Never advance from the previous clamped result.
4. Keep dates within the half-open segment and requested window. Exclude paused intervals and dates on or after an effective cancellation. Resume preserves the original rhythm unless the user selects a new anchor. Do not backfill missed payments.
5. For each occurrence choose the latest price effective on or before its date. Reject a schedule without a covering price. Use the same function for list previews, calendar, charts, detail and file export.
6. Sort by date, service and stable ID. Derive one occurrence per plan and date. A price change effective that morning applies to that payment. An overlapping schedule is a validation error.

**Boundary examples.** January 31 → February 28 → March 31 in 2027. A yearly February 29 plan falls on February 28 in 2025 and returns to February 29 in 2028. A quarterly November 30 charge rolls to February 28 then May 30. Sunday/Monday preferences only move grid columns. A weekly schedule may produce five real charges in a month.

## Fixtures

Freeze the brief’s test clock at **27 December 2026**. For the interactive live demo, generate equivalent dates around the current month, keep historical events anchored to their billing days and derive every displayed total. Maintain an eight-month demo window from five months before through two months after. Freeze the following fixture for regression screenshots.

| Plan | First known event and changes | Category | Next event |
|---|---|---|---|
| Netflix | 12 Jul 2026, $15.49 monthly | Entertainment | 12 Jan 2027 |
| Spotify | 16 Jul $10.99 monthly, $11.99 from 1 Oct | Entertainment | 16 Jan 2027 |
| Figma | 22 Aug $12 monthly, $15 from 1 Nov | Work | 22 Jan 2027 |
| iCloud+ | 31 Jul $2.99 monthly, clamp shorter months | Storage | 31 Dec 2026 |
| Duolingo Max | Trial converts 2 Jan 2027 at $29.99 monthly | Education | 2 Jan 2027 |
| Amazon Prime | Active yearly contract with next known charge $139 on 14 Jan 2027 | Entertainment | 14 Jan 2027 |

Prime is already active for rate projections. Do not synthesize a past January charge. The app fixture on the 851px frames is a separate list of just Spotify at $11.99 due on 28 December with the clock also on the 28th.

| Screen | Expected result |
|---|---|
| December | $15.49 + $11.99 + $15 = $42.48 elapsed. $2.99 due in four days. Total $45.47 |
| Trial alert | Six days to conversion. Review opens Duolingo |
| Next 30 days | iCloud+, Duolingo, Netflix, Prime, Spotify, Figma in that order. Six events, $214.46. Last three total $165.99 |
| List | All 6, Active 5, Trial 1, Paused 0, Cancelled 0 |
| Annual and monthly | $45.47 × 12 + $139 = $684.64. Divide by 12 for $57.05 displayed. Multiplying rounded $57.05 back loses four cents |
| Spotify | 3 × $10.99 + 3 × $11.99 = $68.94 elapsed. Current annual $143.88 |
| Insights Jul–Dec | $29.47, $41.47, $41.47, $42.47, $45.47, $45.47. Total $245.82, mean $40.97 |
| Categories | Entertainment $39.06, Work $15.00, Storage $2.99 monthly |
| Countdown rollover | At Dec 28, Dec 31 is three days away. The fixed Jan 2 trial is five days away. A six-day badge requires Jan 3 |

## Engineering

### Proposed stack and file ownership

Use the brief’s Next.js App Router, React, TypeScript, Tailwind, Radix/shadcn primitives, Lucide, Motion, date-fns, Zod, Supabase Auth and Postgres, Vitest, Playwright and Vercel. Pin compatible versions and commit the lockfile during setup. Use client components for the interactive grid, local persistence, dialogs and charts. Keep marketing prose server-renderable. Avoid a second business rules implementation on the server.

| Proposed path | Responsibility |
|---|---|
| src/app/page.tsx, src/components/landing/ | Public sections and isolated demo |
| src/app/app/layout.tsx, src/app/app/page.tsx | App shell, workspace provider and Calendar |
| src/app/app/subscriptions/page.tsx, src/app/app/subscriptions/[id]/page.tsx | Searchable management list and record view |
| src/app/app/insights/page.tsx, src/app/app/settings/page.tsx | Analysis and account controls |
| src/app/sign-in/page.tsx, src/app/auth/callback/route.ts | Identity entry and verified exchange |
| src/components/ui/, src/components/plans/, src/components/calendar/ | Reusable controls, workflows and calendar presentation |
| src/domain/, src/fixtures/ | Validation, recurrence, projections, fixtures and injected clock |
| src/data/, src/lib/supabase/ | Demo, guest and account adapters, version checks, session clients |
| src/lib/backup/, src/lib/ical/ | File formats and preview builders |
| supabase/migrations/, tests/ | Versioned database changes, access tests and end-to-end flows |

### Data model

| Entity | Required data and invariants |
|---|---|
| Workspace | ID, owner context, currency, timezone, tracking start, revision. Demo, guest and account have disjoint namespaces |
| Preferences | Week start, date format, alert lead, theme choice. Keep device-specific theme local and workspace billing preferences with the list |
| Subscription | Stable UUID, workspace, origin ID, name, service key, tile, category, optional nickname, URL and notes, creation time, revision |
| Schedule segment | Plan ID, starts_on, ends_before, cycle, original anchor, optional trial start and conversion. No overlap for a plan |
| Price history | Plan ID, effective_from, amount_minor. Unique per plan and date, sorted ascending |
| Lifecycle interval | Plan ID, paused or cancelled, start and optional end. Derive status at a requested date. Restart opens a new segment |
| Mutation log | Owner, unique operation ID, expected revision, result revision and sync state. Keep deletion markers long enough to prevent stale resurrection |
| Derived occurrence | Plan ID, local date, historical amount, currency, trial conversion flag. Rebuild for each requested range |

Read flows request one versioned snapshot. A mutation validates input, checks owner and expected revision, writes related rows atomically, advances revision, then publishes invalidation. A failed command must be distinguishable from an empty result. Prefer a shared repository interface for readSnapshot, applyCommand, previewImport and subscribe.

### Persistence, sync and failure recovery

- **Demo.** Keep a tab-scoped disposable workspace. Do not put sample IDs into account queues. Load sample data opens this sandbox even from Settings with a real list. Explain that leaving restores the personal list. This avoids destructive sample replacement.
- **Guest.** Use IndexedDB transactions for the list, history and revision. This is a deliberate refinement of the brief’s localStorage suggestion to handle simultaneous writers. Keep tiny display preferences in localStorage. Read the latest version inside every write transaction. Notify other tabs via BroadcastChannel after commit and refetch on visibility changes. Never persist an old in-memory list when a tab unloads.
- **Storage blocked or full.** State that changes could not be saved, keep the draft, offer local export and retry. If a migration fails preserve the old data and open recovery. Do not silently reset.
- **Member.** Cloud is authoritative. Scope cache and pending writes by account. Mark offline edits pending only once durably queued. Replay in order after identity verification. Safe unrelated mutations may rebase. A conflicting edit opens a comparison of local and current values. A remote deletion requires explicit recreation. Pending commands must never cross accounts.
- **Remote changes.** Refresh on sign-in, foreground and reconnect. Invalidate on remote change notifications when available. Protect dirty drafts. On expired auth hold queued work for the same verified account. Block destructive server operations while offline.
- **Access.** Enforce ownership on workspace and every child table through row-level policies for read, insert, update and delete. Derive account identity from a verified session. Keep elevated credentials server-side. Test two independent accounts and anonymous access. Exclude notes, service names, emails, auth codes and amounts from analytics and error logs.
- **Implementation references.** [Supabase server-side clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client) and [Postgres row security](https://supabase.com/docs/guides/database/postgres/row-level-security).

### Files and reminders

**JSON backup.** Use a versioned envelope containing schemaVersion, exportedAt, currency, timezone, trackingStart, preferences, plans, schedules, prices and lifecycle. Exclude tokens, private account identifiers, pending commands and demo records. Reassign ownership on import. Preserve origin IDs for repeat merges. Validate before and after migration. Warn that the file is readable by anyone who has it. Export locally with a dated filename. Import into an account syncs approved records only.

**Calendar download.** Generate explicit all-day events for the chosen interval so clamped dates survive. Use deterministic UIDs per plan/date, UTC creation timestamp, date-only start, exclusive next-day end and a display alarm with the chosen lead. For two days use `TRIGGER:-P2D`. Escape text, fold long lines and use CRLF. Exclude private notes and payment nicknames. Explain that alert delivery depends on the importing calendar. Test one real import and a re-export after cancellation before release.

**Out of scope for the first release.** Bank login, payment execution, automatic cancellation, emailed or push renewal alerts, bank CSV detection, budgets, exchange rates, shared-plan splitting, usage check-ins, yearly recap and installable offline-first distribution. The review raised these as future ideas. The savings calculator, JSON backups, calendar alerts and optional account sync are included.


## Tracker

Check a phase only after its exit test passes. Branch names are suggestions. Keep repository conventions if they differ.


### Foundation

- [x] [00 · Reference baseline](#phase-0) · `feature/reference`
- [x] [01 · Project setup](#phase-1) · `feature/foundation`
- [x] [02 · Theme and type](#phase-2) · `master`
- [x] [03 · Controls and overlays](#phase-3) · `feature/primitives`

### Data and calculations

- [x] [04 · Domain contracts](#phase-4) · `master`
- [x] [05 · Billing engine](#phase-5) · `feature/recurrence`
- [x] [06 · Totals and forecasts](#phase-6) · `feature/totals`
- [x] [07 · Local workspace](#phase-7) · `feature/guest-storage`

### First complete guest journey

- [x] [08 · App navigation](#phase-8) · `feature/shell`
- [x] [09 · Calendar grid](#phase-9) · `feature/calendar`
- [x] [10 · Agenda and trials](#phase-10) · `feature/agenda`
- [x] [11 · Add and edit](#phase-11) · `feature/plan-form`
- [x] [12 · Public landing](#phase-12) · `feature/landing`

### Management and portability

- [x] [13 · List management](#phase-13) · `feature/subscriptions`
- [x] [14 · Plan detail](#phase-14) · `feature/detail`
- [x] [15 · Lifecycle actions](#phase-15) · `feature/lifecycle`
- [x] [16 · Preferences](#phase-16) · `feature/settings`
- [x] [17 · Backup and recovery](#phase-17) · `feature/backup`
- [x] [18 · Calendar files](#phase-18) · `feature/ical`

### Accounts and analysis

- [x] [19 · Database ownership](#phase-19) · `feature/database`
- [ ] [20 · Real authentication](#phase-20) · `feature/auth` · staging check pending
- [ ] [21 · Migration and sync](#phase-21) · `feature/sync`
- [x] [22 · Offline and conflicts](#phase-22) · `feature/offline`
- [x] [23 · Insights and savings](#phase-23) · `feature/insights`
- [ ] [24 · Account exit](#phase-24) · `feature/account-exit`

### Release

- [ ] [25 · Responsive motion pass](#phase-25) · `feature/polish`
- [ ] [26 · Release verification](#phase-26) · `feature/release`

## Phase briefs

Work in order. After Phase 12 the whole guest entry path should work. After Phase 18 guests can maintain and back up a list. Account work starts only after those local operations have reliable tests.

### Phase 0

**Reference baseline** · `feature/reference`

Catalogue the 11 originals and define the 375, 455, 851 and 1280px comparison views. Separate the two fixture clocks.

**Where to work** - `docs/design`, `tests/fixtures`

**Exit test** - Identify an SVG or written requirement for every route and label the inferred states.

### Phase 1

**Project setup** · `feature/foundation`

Create the Next.js TypeScript project with pnpm, Tailwind, lint, typecheck, unit and browser test scripts. Record environment variables without secrets.

**Where to work** - `package.json`, `src/app/layout.tsx`, `.env.example`

**Exit test** - Run a clean install, production build and smoke test from a fresh checkout.

### Phase 2

**Theme and type** · `feature/tokens`

Create semantic light and dark variables, font loading, pre-paint theme selection and the receipt mark.

**Where to work** - `src/app/globals.css`, `src/components/theme`

**Exit test** - Reload both themes and verify no colour flash or clipped hero letters.

### Phase 3

**Controls and overlays** · `feature/primitives`

Build the control families in Design. Implement focus return, sheet keyboard handling, pending and Undo states.

**Where to work** - `src/components/ui`

**Exit test** - Navigate a nested dialog using only the keyboard and cancel a dirty form.

### Phase 4

**Domain contracts** · `feature/models`

Define versioned schemas for plans, money, dates, lifecycle and commands. Add both sample datasets.

**Where to work** - `src/domain/schema.ts`, `src/fixtures`

**Exit test** - Reject malformed dates, conflicting price entries and unknown currency codes.

### Phase 5

**Billing engine** · `feature/recurrence`

Implement the date iterator, intervals, price lookup and status selectors with an injectable clock.

**Where to work** - `src/domain/occurrences.ts`

**Exit test** - Pass leap-year, month-end, trial, pause and restart cases.

### Phase 6

**Totals and forecasts** · `feature/totals`

Implement elapsed, upcoming, month, range, annual and category selectors. Derive the landing card from these.

**Where to work** - `src/domain/totals.ts`

**Exit test** - Reproduce every expected fixture amount in integer minor units.

### Phase 7

**Local workspace** · `feature/guest-storage`

Build demo isolation, guest transactions, revision checking and cross-tab invalidation. Include storage failure recovery.

**Where to work** - `src/data/guest.ts`, `src/data/demo.ts`

**Exit test** - Two tabs adding and editing different plans lose no data. A stale edit conflicts.

### Phase 8

**App navigation** · `feature/shell`

Create the six inner routes, shared shell, guest navigation, compact bottom bar, loading and unavailable states.

**Where to work** - `src/app/app`, `src/components/shell`

**Exit test** - Check direct URLs, Back, bottom safe area and Settings access as a guest.

### Phase 9

**Calendar grid** · `feature/calendar`

Build C with month navigation, variable week counts, day markers and O2. Use a read-only fixture first.

**Where to work** - `src/components/calendar`

**Exit test** - Navigate December to January, select a four-charge day and add on an empty date.

### Phase 10

**Agenda and trials** · `feature/agenda`

Add the split totals, upcoming segment, conversion banners, agenda and all empty states.

**Where to work** - `src/components/calendar/Agenda.tsx`

**Exit test** - Compare six ordered events against the fixture and confirm a blank workspace hides zero summaries.

### Phase 11

**Add and edit** · `feature/plan-form`

Build O1, preset search, custom identity, trial mode, validation, atomic save and guarded Undo.

**Where to work** - `src/components/plans/PlanForm.tsx`

**Exit test** - Add a custom plan, reload, edit it and recover a failed save without losing input.

### Phase 12

**Public landing** · `feature/landing`

Assemble L with the shared grid, feature cards, backup links, FAQ and CTA variants. Route demo entry through isolated storage.

**Where to work** - `src/app/page.tsx`, `src/components/landing`

**Exit test** - Exercise all anchors, both themes and Start my own list with a pre-existing guest record.

### Phase 13

**List management** · `feature/subscriptions`

Build S with combined filters, sorting, responsive rows and selection. Connect menus to command handlers.

**Where to work** - `src/app/app/subscriptions`

**Exit test** - Search a category, clear it, select multiple rows and confirm hidden rows remain unchanged.

### Phase 14

**Plan detail** · `feature/detail`

Implement D, historical payments, price steps, correction preview and rate summaries.

**Where to work** - `src/app/app/subscriptions/[id]`

**Exit test** - Verify the Spotify history, scheduled increase and origin-aware return path.

### Phase 15

**Lifecycle actions** · `feature/lifecycle`

Wire pause, resume, restart, O3, O4, delete and bulk confirmations. Preview exactly which events change.

**Where to work** - `src/domain/lifecycle.ts`, `src/components/plans`

**Exit test** - Cancel on conversion day, restart later and prove the first period remains intact.

### Phase 16

**Preferences** · `feature/settings`

Build P with all local preferences, reminder lead, current count and device export metadata.

**Where to work** - `src/app/app/settings`

**Exit test** - Change the week start and lead in another tab. Verify the landing text and actual dates.

### Phase 17

**Backup and recovery** · `feature/backup`

Implement JSON export, schema migration, O6, deduplication, replace confirmation and clear-list recovery.

**Where to work** - `src/lib/backup`

**Exit test** - Round-trip all history, repeat the import and reject a corrupted file with zero writes.

### Phase 18

**Calendar files** · `feature/ical`

Build O5 and the shared event writer used by landing, Calendar and Settings.

**Where to work** - `src/lib/ical`

**Exit test** - Parse the file and inspect an imported event for Feb 28 and Mar 31 with a three-day alert.

### Phase 19

**Database ownership** · `feature/database`

Create versioned tables, constraints, ownership policies and an atomic mutation entry point. Verify migrations on a clean test database.

**Where to work** - `supabase/migrations`, `tests/database`

**Exit test** - Account B cannot read or alter account A’s plans, prices, schedules or operations.

### Phase 20

**Real authentication** · `feature/auth`

Implement A and A1, email return, Google cancellation, verified session restoration and safe redirects.

**Where to work** - `src/app/sign-in`, `src/app/auth`, `src/lib/supabase`

**Exit test** - Verify both providers in staging. Missing, expired and reused codes grant no session.

### Phase 21

**Migration and sync** · `feature/sync`

Connect O7, owner-scoped snapshots, reconciliation and duplicate-safe retries.

**Where to work** - `src/data/account.ts`, `src/components/MergeDialog.tsx`

**Exit test** - Decline once, later merge deliberately and retry after a lost response. Verify a second device.

### Phase 22

**Offline and conflicts** · `feature/offline`

Add durable member queue, reconnect replay, revision comparisons and session expiry behavior.

**Where to work** - `src/data/outbox.ts`, `src/data/conflicts.ts`

**Exit test** - Simulate two offline edits and a remote deletion. Confirm no silent overwrite or resurrection.

### Phase 23

**Insights and savings** · `feature/insights`

Implement I with range controls, accessible stacked bars, category rates, change log and selection-only savings.

**Where to work** - `src/app/app/insights`, `src/components/charts`

**Exit test** - Verify $245.82 and $282.88, toggle range and check that no plan mutation occurred.

### Phase 24

**Account exit** · `feature/account-exit`

Finish sign-out, purge, clear list, verified deletion and resumable failure handling.

**Where to work** - `src/app/app/settings`, `src/app/api/account`

**Exit test** - Run with disposable accounts. Verify browser Back, second tab, retained guest data and unrelated owner.

### Phase 25

**Responsive motion pass** · `feature/polish`

Apply Movement across all views. Compare to each frame and check keyboard, zoom, reduced motion and phone keyboards.

**Where to work** - `src/components`, `tests/visual`

**Exit test** - No obscured last row, sideways page scroll, focus loss or clipped text at target widths.

### Phase 26

**Release verification** · `feature/release`

Run the acceptance matrix, configure staging and production callbacks, document backups, migrations and rollback. Prepare a release PR.

**Where to work** - `tests/e2e`, `README.md`, `deployment configuration`

**Exit test** - Clean CI and staging walkthrough. Record skipped checks and obtain deployment authorization before publishing.

## Acceptance

Run these journeys against disposable data. Record the environment, viewport, theme, expected result, observed result and evidence. Treat every row below as pending until the app exists.

| Test | Steps | Pass condition |
|---|---|---|
| T01 · First impression | Clear app state, open /, select a charge, browse July, return to Today | Demo stays labelled and the month, rows and totals agree |
| T02 · Isolation | Create a personal record, enter demo, edit and leave | Original record survives. Demo edits never enter backups or sync |
| T03 · Empty to populated | Add the one-plan fixture from empty Calendar | Exactly one row and matching count in S and P. I offers Add |
| T04 · Concurrent guest edits | Open two tabs, add A in one, add B in the other, edit A and reload both | Both records and latest accepted version survive |
| T05 · Boundary | Insert charges at today, day 29 and day 30 | Upcoming contains the first two only |
| T06 · Crowding | Place four renewals on one day at 375px | One icon and +3 lead to four readable rows with correct total |
| T07 · Historical integrity | Raise Spotify in October, pause in January, resume in March | July–September retain $10.99 and paused dates are absent |
| T08 · Trial | Cancel a trial on its conversion date, then revisit the forecast | No conversion fee, no continuing trial warning |
| T09 · Import rollback | Preview Replace, edit in another tab and then confirm | Preview refreshes. No newer record disappears |
| T10 · Calendar alerts | Set three days, export from both demo and app and inspect alarm | Chosen timing in both files. No personal services in demo output |
| T11 · Login | Try invalid callback, valid Google login, email login and replay | Only a verified fresh exchange establishes a new session |
| T12 · Merge | Decline upload, revisit, resolve a duplicate, retry same request | Local list retained. Cloud receives only approved records once |
| T13 · Offline | Save offline, sign-in expires, attempt to switch identity | Pending work remains bound to its original account |
| T14 · Trends | Load full fixture, select October, toggle Prime and Spotify in What if | October $42.47, preview $282.88, unchanged records |
| T15 · Exit | Export, sign out, inspect Back, sign in, clear list, then delete test account | Separate guest data survives. No member data leaks or false deletion success |
| T16 · Accessibility | Navigate by keyboard, zoom to 200%, use reduced motion, open forms with mobile keyboard | Focus and actions stay visible. All data and errors have text alternatives |
| T17 · Faults | Simulate quota, network, invalid import, missing record and server errors | Actionable recovery in each case, no false success or destructive fallback |

### Visual sign-off

Capture 375px phone, 455px reference mobile, 851px tablet and 1280px desktop in both themes. Check landing, sign-in, empty and populated Calendar, S, D, I, P and each overlay. Include a six-week month, long service names, INR, a very large amount, a cancelled trial and a long error. Compare against matching frames first. Label new compositions as inferred. The supplied 851px full-page capture includes fixed controls mid-content. Test actual scrolling and hit targets on a device.

### Development loop

After Phase 1 has created the corresponding scripts, use this baseline from the repository root. Run database and provider tests only against disposable environments.

```zsh
git status --short --branch
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm exec vitest run
pnpm build
pnpm exec playwright test
git diff --check
```

Do not mark visual verification complete based on a successful build. Before a release, confirm the callback allowlist, environment separation, owner policies, backup restore, session purge, sample isolation and a real calendar import. For a failed deployment restore the previous compatible build, disable affected writes if needed and reconcile pending migrations before resuming.

## Handoff

### Resume in a new session

> Read SUBTOTAL.md and inspect the current Git state. Identify the first unfinished phase and check its prerequisites. Use the supplied SVG that matches the screen, and the written brief for missing states. Work through one phase at a time. Keep the neo-brutalist design and use original implementation code. Give me precise macOS zsh commands, actual file paths, complete code for the files we change, the expected UI and tests, then a commit message and PR summary. If something fails, diagnose it before moving forward. Wait for my “done” between implementation phases.

### Eight parts of each implementation handoff

1. Goal and user-visible outcome.
2. Reference frame, relevant requirements and assumptions.
3. Existing repository state and exact branch commands.
4. Files to create or change and why.
5. Complete implementation in dependency order.
6. Commands, expected results, manual walkthrough and failure checks.
7. Commit message, PR title and concise review summary.
8. Tracker update with verified evidence, unresolved issues and next phase.

| Date | Last verified work | Branch / commit | Next action |
|---|---|---|---|
| 28 Dec 2026 | Requirements prepared, all 11 SVGs inspected and sample arithmetic checked | No implementation yet | Phase 0, establish the visual baseline |
| 28 Dec 2026 | Phase 0 passed reference and fixture checks. Gallery browser layout remains unverified. | feature/reference | Phase 1, project setup |
| 28 Dec 2026 | Phase 1 passed frozen install, checks, build and four smoke tests using Chromium 158 via executable override | feature/foundation | Phase 2, theme and type |
| 28 Dec 2026 | Phase 2 passed checks, build and eight browser tests. Reviewed both themes at all four widths. | master | Phase 3, controls and overlays |
| 28 Dec 2026 | Phase 3 passed 3 unit and 13 Chromium tests, including nested keyboard dismissal and Undo. Verify real mobile keyboards separately. | feature/primitives | Phase 4, domain contracts |
| 28 Dec 2026 | Phase 4 passed reference checks, 40 unit tests, production build and 16 browser tests. | master | Phase 5, billing engine |
| 28 Dec 2026 | Phase 5 passed 84 unit tests, reference checks, production build and 16 Chromium tests. | feature/recurrence | Phase 6, totals and forecasts |
| 28 Dec 2026 | Phase 6 passed 109 unit and 18 Chromium tests, production build and reference checks. | feature/totals | Phase 7, local workspace |
| 28 Dec 2026 | Phase 7 verified independent writes, conflicts, recovery and cross-tab refresh in Chromium. | feature/guest-storage | Phase 8, app navigation |
| 28 Dec 2026 | Phase 8 checked guest navigation, direct entries, focus on Back, storage retry and compact safe areas in Chromium. | feature/shell | Phase 9, calendar grid |
| 28 Dec 2026 | Phase 9 checked week layouts, keyboard navigation, crowded dates, guest saves and date focus after Back. | feature/calendar | Phase 10, agenda and trials |
| 28 Dec 2026 | Phase 10 reconciled the split month and rolling ledger, trial alerts, compact order and empty guest state. | feature/agenda | Phase 11, add and edit |
| 28 Dec 2026 | Phase 11 added the guest editor, trial and price previews, failed-save retry and guarded Undo. | feature/plan-form | Phase 12, public landing |
| 29 Dec 2026 | Phase 12 verified the public calendar, section navigation and isolated demo edits. | feature/landing | Phase 13, list management |
| 29 Dec 2026 | Phase 13 verified visible-only selection, atomic actions and filter restoration. | feature/subscriptions | Phase 14, plan detail |
| 29 Dec 2026 | Phase 14 added historical estimates, dated price review and origin-aware navigation. | feature/detail | Phase 15, lifecycle actions |
| 29 Dec 2026 | Phase 15 added cancellation, restart and renewal previews. | feature/lifecycle | Phase 16, preferences |
| 29 Dec 2026 | Phase 16 added guest preferences, reminder previews and local JSON downloads. | feature/settings | Phase 17, backup and recovery |
| 29 Dec 2026 | Phase 17 added portable backups, preview, restore and clear with undo. | feature/backup | Phase 18, calendar files |
| 29 Dec 2026 | Phase 18 added local calendar downloads, selection and reminder previews. | feature/ical | Phase 19, database ownership |
| 29 Dec 2026 | Phase 19 added owner policies, account snapshots and atomic writes. | feature/database | Phase 20, real authentication |
| 29 Dec 2026 | Phase 20 added Google and email sign-in with server verification. | feature/auth | Verify both providers on staging, then Phase 21 |
| 29 Dec 2026 | Phase 21 connected account lists and browser import review. | feature/sync | Verify staging sync before Phase 22 |

### Phase 4 handoff

Import the version 1 workspace and command contracts from `src/domain/schema.ts`. A plan inherits its workspace currency. The schedule anchor is the first known payable date, including trial conversion. Interval ends are exclusive. For the December 27 demo, Prime is active before its January anchor and the trial starts on the snapshot date because its earlier start is unknown.

Use `src/fixtures/samples.ts` for deterministic inputs. Keep the independent expectations in `tests/fixtures`. The preview remains isolated. Command validation does not authenticate users, perform writes or deduplicate retries.

After a GitHub merge, switch to master and fast-forward from origin/master before the next phase. Keep related tests with each implementation commit.

### Phase 5 handoff

Use `occurrences(workspace, { from, until })` for date windows and `upcomingCharges(workspace, clock)` for the rolling 30 days. The optional clock returns a Date. The end date is exclusive. Read `statusOn(plan, date)` and `priceOn(plan, date)` from validated plans. Status can be scheduled before the first segment or inactive in a gap. A missing effective price throws.

Use `watchBillingDay(timeZone, notify)` when building the workspace provider. It reports the initial date and changes. Call its cleanup function when unmounting or changing timezones. Keep aggregate selector logic in Phase 6. Do not generate a second payment schedule.

### Phase 6 handoff

Use `monthTotals`, `upcomingTotals`, `rangeTotals` and `landingSummary` from `src/domain/totals.ts`. Unknown months are null. A partial tracking month contributes once to the mean. The sample card uses the fixed December 27 clock until the live demo phase.

Use `forecast` and `savings` from `src/domain/forecasts.ts` for active annual rates and hypothetical savings. Category projections distribute leftover minor units by largest remainder. Keep actual renewal totals separate from annualized estimates.

### Phase 7 handoff

Create one `createDemo(seed)` instance for a demo session and discard it on exit. Keep it separate from the guest provider. For guests, `subscribe(receive, failed)` delivers the initial snapshot and later revisions. Dispose the subscription on exit. Keep unsaved form inputs separate from incoming snapshots.

Use revision zero for a new plan. For an edit, retain both the workspace and plan revisions from when the form opened. Pass the command to `applyCommand` and reuse its operation ID only when retrying that command. A `RevisionConflict` carries the latest workspace for comparison. Never replace the draft's revision automatically to force a save.

On `StorageFailure`, keep the editor open. Offer retry and `exportDraft(error)` if the command is available. Use `exportRecovery()` for an unreadable schema when IndexedDB is accessible. Both exports return JSON blobs containing personal data. Never clear the database on a read error. Wire these states into the shell and editing flows when their screens are built.

### Phase 8 handoff

The shared layout under `/app` keeps guest storage and billing-day subscriptions alive across inner routes. Use `useWorkspace()` inside the layout for the current snapshot and local date. The public sample stays separate. Do not import a fixture into guest storage when developing the grid.

Phase 9 replaces the Calendar summary with the month grid. Keep the shell’s single Add trigger, bottom clearance and theme control. The Phase 11 editor will replace the Add notice. Sign-in currently offers guest entry only. Subscription details and Settings are read-only.

Keep `Screen` as the destination heading and preserve stable plan row IDs for Back navigation. When filtering arrives, restore the list view before focusing the row. Keep private search text and drafts out of URLs.

### Phase 9 handoff

Use `calendarMonth` to share the selected month's ordered charge rows with the Phase 10 agenda. Keep Next 30 days anchored to the workspace billing day even when the user browses another month. The read-only sample uses the fixed demo clock and never writes into the guest list.

The guest Add action saves a monthly plan using today's date or the selected calendar date. The full Phase 11 editor should replace Quick Add and retain the chosen date, command retry identity and storage recovery behavior. Import and the full agenda remain later work.

The calendar stores its return date in the current history entry. Keep that state when linking a charge to its subscription. On compact phones the calendar scrolls above the floating Add action and bottom navigation.

### Phase 10 handoff

The calendar and ledger use the billing date from the active workspace. Keep the rolling window independent of the browsed month. The fixed sample has six charges worth $214.46 and one trial converting in six days. Use the sample query on read-only links and keep personal writes out of sample views.

Replace Quick Add with the Phase 11 form in both entry points. Preserve the draft guard, pending lock, selected billing date and failed-save export. Use the saved plan revision to guard Undo. Let the existing workspace subscription refresh the grid, agenda and trial banners after a commit.

### Phase 11 handoff

Open Add from the header, the empty calendar or a selected date. Search the bundled presets or enter a custom service. Back keeps the draft. The first save can set the workspace currency. Subsequent plans share it.

Open a guest subscription and choose Edit subscription. Price changes require a date on or after the latest rate. A new billing schedule starts on the chosen date and preserves earlier charges. Moving an unbilled first trial updates its conversion in place.

Retry a failed save without changing the form to reuse the operation ID. Export draft downloads private plan data. Undo checks the saved plan revision and offers Review when another tab has changed it.

For Phase 12, keep sample entry separate from guest storage. Check Start my own list with an existing guest subscription and confirm its history survives the trip through the demo.

### Phase 12 handoff

The public calendar uses the fixed sample clock. The editable demo at
`/demo` keeps changes in memory until exit or reload. The guest calendar
continues to use IndexedDB. The production build and 48 Chromium tests
passed on Linux, including editing a sample and restoring a guest plan.

Keep account features and backup actions labelled as planned until their
respective phases. The backup links currently explain import and export
in guest Settings. Phase 13 starts with the personal subscription list.

### Phase 13 handoff

The subscriptions list uses the workspace billing date. Its summary
covers all active paid plans. Search and category narrow the counts
before the status filter runs. Only visible selections can enter a
batch. Pause and resume take effect today and keep the billing anchor.

Linux Chromium passed 50 browser tests. Three focused unit tests covered
list derivation and management commands. Phase 14 should preserve the
originating row and filters when expanding details. Dated cancellation
and restart belong to Phase 15. Backup import remains in Phase 17.

### Phase 14 handoff

Detail separates elapsed estimates from the next scheduled charge.
Spotify totals $68.94 through December 26 on the sample clock. A rate
starting January 1 changes the January bill while December’s annual
equivalent remains $143.88. Corrections stop at the next price step.

Pause, resume and deletion use the existing guest commands. Phase 15
adds dated cancellation, restart and event previews. Unsaved recovery
text is available only until the user leaves the detail page.

### Phase 15 handoff

Use the first day without billing as the cancellation boundary. A trial
cancelled on conversion day generates no conversion fee. A future
cancellation can be undone. An effective cancellation requires a new
start date and price to resume tracking. Restart inherits the cycle and
replaces schedules and prices from the new date onward.

The provider remains responsible for billing. Help points to account
settings and the saved website when available. Phase 16 owns the
local preferences and reminder lead.

### Phase 16 handoff

- Settings uses the guest command revision for currency and preferences. Any saved subscription locks currency, including paused and cancelled plans. Appearance uses the existing device toggle.
- Open the landing page first, then select Monday and a three-day lead in another tab. December 1 should occupy the second column. The December 31 sample renewal should show a December 28 reminder. Only display preferences flow into the sample.
- JSON export starts in Settings. The device timestamp records initiation only. Phase 17 should reuse the versioned guest export in `src/data/local-export.ts` for migration, import and recovery. Preserve origin IDs and assign destination ownership during import.
- Calendar files remain in Phase 18. No email or push notifications are scheduled.

### Phase 17 handoff

- Import a JSON backup from Settings, the landing page, or either empty guest list entry. Choose a file or drop it onto the picker. The destination is the current browser’s guest workspace.
- Backup version 2 keeps origin IDs and omits device-local plan IDs. The reader validates version 1 IDs before migration. Both formats retain schedules, price history, lifecycle, notes and billing preferences. The stored workspace remains at schema version 1.
- Merge matches origins in the same currency, skips identical records and requires a choice for every conflicting record. Replacement requires confirmation and adopts the file’s settings. Export the current list first to keep a permanent recovery copy.
- A newer workspace revision invalidates approval. Restore, clear and undo use the existing IndexedDB snapshot and operation receipt transaction. An invalid file or failed transaction must leave both stores unchanged.
- Clear keeps currency, time zone and preferences. Undo is held in memory while Settings remains open at the cleared revision. After leaving or changing the workspace, recovery requires a saved backup. Provider billing is unaffected.
- Phase 18 adds calendar file generation. Keep calendar event fields separate from private JSON history.

### Phase 18 handoff

- Open Add to calendar from Calendar or Settings. The landing preview and demo export labelled samples on the sample clock. A saved reminder lead is shared across these views.
- Export the next 30 days or 12 months from today. Each subscription with charges in the interval appears once in the picker. A file-specific lead leaves Settings unchanged.
- The writer emits explicit all-day events with exclusive ends and a display alarm. Files include service names and scheduled prices. Keep exported files private. Notes and payment nicknames are excluded.
- A download is a snapshot. Remove superseded events before re-importing. A cancellation changes future exports and cannot remove events already imported.
- Parser checks covered February 28, March 31, three-day alarms and re-export after cancellation. Before release, import into a disposable calendar in a real client and verify alarm handling and duplicate behavior. Never use a personal calendar for automated tests.

### Phase 19 handoff

- Run `bash tests/database/run.sh` with PostgreSQL 17 tools on PATH as a non-root user. The runner creates a disposable cluster, installs simulated Auth identities and applies the migrations in order. It also uses the bundled PostgreSQL dblink extension to exercise two simultaneous writers. Never run the fixture SQL against a shared database.
- For staging, apply the SQL files in `supabase/migrations` in timestamp order. Verify privileges and two real sessions before enabling account access. Keep request bodies out of logs.
- Call `subtotal_open(p_currency, p_zone)` once a session is verified. Reopening returns the same workspace ID. `subtotal_snapshot()` returns null before initialization. Validate the response with the workspace schema and handle errors separately.
- Pass a version 1 command to `subtotal_apply(cmd)` for putPlan, deletePlan, setPreferences or setCurrency. The result is the committed revision. Reuse the identical command for a retry. On a stale revision, refetch and reconcile before issuing a new operation. Recreate a deleted plan with a fresh ID.
- Phase 20 supplies real authentication. Phase 21 connects account reads, sync and invalidation. Keep bulk changes and guest migration out of the single-plan API until their transaction boundaries are defined. Guest and demo storage remain local.

### Phase 20 handoff

- Follow [the setup guide](docs/phase-20-setup.md) for a fresh staging project, the existing migrations, Google consent settings, hosted email links and the preview deployment. Keep the Phase 20 checkbox open until the live provider checks pass.
- The server exchanges a PKCE code, verifies the user, sets HTTP-only cookies and redirects to an allowed workspace path. Account status refreshes on app entry, tab visibility and history restoration. Starting another login in the same browser can replace the previous pending flow.
- Playwright starts the app with loopback-only test settings. The provider fixture runs on port 3117 and requires no real Google or Supabase credentials. Use a separate browser profile for the live walkthrough.

### Phase 21 handoff

- Run the staging setup guide from `feature/sync`. Check the project reference and migration history. Apply the batch migration before deploying account writes. No new environment variables are needed.
- Use synthetic subscriptions in a fresh browser profile. Add a guest plan, then sign in. Check the account email and local count. Escape defers the prompt. Reload and select **Keep my account list only**. Reload again and confirm the list is empty and the prompt stays closed.
- Open **Settings → Review browser list** and select **Add them to my account**. Confirm one subscription appears. Review again, keep the account version and confirm there is still only one. The browser copy is retained and visible after sign-out.
- On a second device, sign in to the same account. Edit the price there, then foreground the original tab. Watch for the updated price. A visible tab also polls every 30 seconds. Confirm a different account sees none of the imported records.
- Run the auth Playwright suite to simulate a lost response after commit. It verifies that the same import is replayed once. The test uses a local provider and isolated browser contexts. Keep the phase unchecked until live verification.
- New accounts start in USD and the opening browser's time zone. An empty account can adopt the imported currency. A populated account cannot mix currencies. Decisions live in browser storage by owner, guest ID and revision. Clearing site data removes this history and the local list.
- Phase 22 covers durable pending writes. A retry within an open import reuses the exact commands. After closing an uncertain import, refresh and review the account before choosing whether to add anything else.

### Phase 22 handoff

- In an already loaded member workspace, disconnect the browser. Edit the same subscription twice. Check the pending count after each save. Only plan saves and preference edits queue offline. Reconnect for deletion, bulk actions, currency changes and imports.
- Queued changes live in IndexedDB on this device. Keep site data until the pending count clears. A cold offline launch is outside this phase. If verification fails while the browser reports a connection, keep the open draft and retry after verification.
- Reconnect with the same verified account. Expect both edits in order. In a second run, delete the original on another device while the first browser is offline. Reconnect and compare each draft with the account. Discarding both must leave the plan deleted. Explicit recreation must produce a single new plan, even when applying the next draft.
- Expire the first session before reconnecting. Verify that a different account sees no pending changes. Return to the original account and check that replay resumes. Normal sign-out waits for pending work to be resolved.
- Run the local auth fixture with `pnpm exec playwright test auth.spec.ts --workers=1` after a production build. Repeat with disposable staging accounts before release. An older client cannot drain queued changes, so finish syncing before rolling back.


### Phase 23 handoff

- Open Insights in the demo. The December 2026 fixture totals $245.82 for July through December. The average is $40.97, the projected annual rate is $684.64 and the remaining scheduled amount is $2.99.
- Select October and check that the dated rows total $42.47. Use Left, Right, Home and End to move between months. Switch to 12 months and verify that months before July display a dash and the average stays unchanged. Expand the table to compare service amounts.
- The change log runs from the start of the chosen range through the workspace billing date, newest first. Price changes compare successive effective prices. Category bars use current active rates, including the monthly share of annual subscriptions.
- Select Spotify and Amazon Prime in What if. Expect $282.88 per year and $23.57 per month. Clear the selection or leave Insights to reset it. The preview issues no workspace command.
- Test an empty guest workspace and a single month with charges. Both offer Add subscription. Only the empty list links to the demo. Check the app at 375, 851 and 1280 pixels in both themes before release.
