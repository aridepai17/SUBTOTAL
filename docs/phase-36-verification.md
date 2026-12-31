# Phase 36 | Vercel design verification

This pass combines the mobile hero, interaction feedback, price comparison, workspace states and performance checks. Start from the Phase 36.2 code. Deploy to the existing Vercel project only.

## Local regression checks

Use the repository's test environment with the fixture authentication provider. Run from the repository root.

```bash
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm exec playwright test tests/e2e/landing-story.spec.ts tests/e2e/workspace-feedback.spec.ts tests/e2e/design-audit.spec.ts --workers=1 --forbid-only
pnpm exec playwright test --workers=1 --forbid-only
```

The sample starts at $11.99 for Spotify. Switching to $13.99 adds $24 to the estimated annual total. Switching to $16.99 adds $60. July through November must stay fixed. Returning to $11.99 restores the $684.64 estimate. The preview calendar still shows $45.47 for December and no guest record is created.

## Repeat the performance check

Run the built app locally in one terminal.

```bash
pnpm start --hostname 127.0.0.1 --port 3101
```

In a second terminal with Chrome installed, run the commands below. Set SITE to the Vercel URL after verifying that the desired commit is live. The default checks only the local landing page. Keep reports outside the repository and avoid exporting an authenticated session.

```bash
SITE=http://127.0.0.1:3101/
REPORTS="$(mktemp -d)"
for run in 1 2 3; do
    pnpm dlx lighthouse@13.9.1 "$SITE" --chrome-flags="--headless" --output=html --output-path="$REPORTS/mobile-$run.html"
    pnpm dlx lighthouse@13.9.1 "$SITE" --preset=desktop --chrome-flags="--headless" --output=html --output-path="$REPORTS/desktop-$run.html"
done
echo "$REPORTS"
```

Compare medians on the same machine. Record LCP, layout shift and blocking time with the scores. Blocking time measures main-thread work and cannot substitute for interaction latency. Track actual user LCP, INP and CLS separately when field measurements are available. Keep mobile and desktop results separate.

## Physical-device acceptance

Use a fresh browser profile or a disposable test account. Record commit, device, OS, browser, text scale, theme and the first failed step. Leave a row pending until someone actually runs it.

| Check                                                                                                                                                | iPhone Safari | Android Chrome |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------- |
| Open the landing page on a cold load. Verify Sign in, theme, personal calendar and demo are distinct and easy to tap.                                | Pending       | Pending        |
| Set larger text and rotate the device. Verify Today stays readable and each price is reachable without horizontal scrolling.                         | Pending       | Pending        |
| Use VoiceOver or TalkBack to navigate the sample price buttons. Verify selected state, annual amount and increase are announced.                     | Pending       | Pending        |
| Enable reduced motion, reload and change prices. Confirm immediate chart changes and no moving notification.                                         | Pending       | Pending        |
| Start an empty guest list. Open Add and enter zero. Correct the error with the software keyboard open. Check the focused field and Save are visible. | Pending       | Pending        |
| Save a disposable plan and tap Undo. Check the notice clears the system inset, stays above navigation and restores the empty state.                  | Pending       | Pending        |
| On a disposable profile, block browser storage if supported. Verify recovery guidance and retry with storage enabled.                                | Pending       | Pending        |
| In a test account, reload after saving and check account identity, calendar and Insights agree. Never use personal data for this test.               | Pending       | Pending        |

## Design sign-off

Ask five first-time visitors to find the next charge, estimate a $5 monthly increase and start a personal list. Record the first click, time to finish, wrong turns and whether help was needed. Review any task fewer than four people finish unaided. Keep this qualitative feedback separate from Lighthouse results.
