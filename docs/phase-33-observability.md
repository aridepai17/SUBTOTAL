# Phase 33 - Observability for Subtotal on Vercel

Phase 33 is ready for local verification. The hosted checks start when the Vercel deployment exists. No additional database migration or analytics account is required. Leave reminder sending disabled.

## Apply the patch on macOS

Start from a clean checkout with the Phase 32 PR merged. If git status lists changes, save them before switching branches. The patch includes the commits.

```bash
cd ~/Projects/SUBTOTAL
git status --short
git switch master && git pull --ff-only origin master &&
git switch -c feature/observability &&
git am ~/Downloads/subtotal-phase-33.patch
git log --oneline master..HEAD
git diff --check master...HEAD
```

If application fails, inspect git status and use git am --abort to return to the pre-patch state before retrying. Leave your local Clerk settings intact. The shell below uses fixture authentication only inside its subshell.

## Verify locally

Use Node 24 and pnpm 11.25.0. Stop any old server on 3100 before running Playwright. Keep generated supabase/.temp/ metadata ignored. Avoid committing .env.local.

```bash
pnpm install --frozen-lockfile &&
pnpm check &&
pnpm exec playwright install chromium
```

Run the full suite with collection disabled.

```bash
(
  export NEXT_PUBLIC_SUBTOTAL_AUTH=supabase REMINDER_SEND_ENABLED=false
  export SUBTOTAL_OBSERVABILITY=false NEXT_PUBLIC_SUBTOTAL_TELEMETRY=false NEXT_PUBLIC_SUBTOTAL_ANALYTICS=false
  pnpm build && pnpm exec playwright test --workers=1 --forbid-only
)
```

Then verify the enabled path. Both public flags are compiled into the browser bundle, so repeat the build when changing them.

```bash
(
  export NEXT_PUBLIC_SUBTOTAL_AUTH=supabase REMINDER_SEND_ENABLED=false
  export SUBTOTAL_OBSERVABILITY=true NEXT_PUBLIC_SUBTOTAL_TELEMETRY=true NEXT_PUBLIC_SUBTOTAL_ANALYTICS=true
  pnpm build && pnpm exec playwright test tests/e2e/observability.spec.ts --workers=1 --forbid-only
)
```

The enabled test intentionally produces a synthetic browser error log. Rebuild with the intended settings before using pnpm start for another purpose.

## Push for review

```bash
git status --short
git diff --stat master...HEAD
git push -u origin feature/observability
```

Open the PR into master and wait for review and CI. After merging on GitHub, with your working tree clean:

```bash
git switch master && git pull --ff-only origin master
git status
```

## Activate at Vercel deployment

1. Use a stable HTTPS project URL on vercel.app. Set SUBTOTAL_ORIGIN to that exact origin without a trailing slash. Retain the existing Clerk and Supabase environment configuration. Keep REMINDER_SEND_ENABLED=false.
2. In the Vercel project's environment variables, set SUBTOTAL_OBSERVABILITY=true for server logs and collection. Set NEXT_PUBLIC_SUBTOTAL_TELEMETRY=true to enable browser error reporting. Start with NEXT_PUBLIC_SUBTOTAL_ANALYTICS=false. Set it to true only if you want screen counts. Leave all three false on other deployments unless explicitly testing them.
3. Redeploy. In Vercel Runtime Logs, filter for subtotal and inspect the JSON message. Server failures use server_error or http_error. Worker outcomes include mail_retry and mail_failed. Browser errors use browser_error and unhandled_rejection. Optional view events show the screen category. Group by area and release to compare failures after a deployment.
4. In a test browser, open the app, visit Calendar then Settings, and inspect POST /api/events in Network. With analytics enabled expect a 204 response, a category and a fixed screen name. With privacy signals active the browser should skip transmission. Check for unexpected 403 responses if the host differs from SUBTOTAL_ORIGIN. A 503 can indicate a missing secret, Vercel forwarding header or unavailable rate limiter.
5. Test the deployment from your terminal. Replace the sample value with the stable project URL.

```bash
export SUBTOTAL_MONITOR_ORIGIN=https://your-project.vercel.app
curl --fail --silent --show-error "$SUBTOTAL_MONITOR_ORIGIN/api/health"
node scripts/uptime.ts
```

6. In GitHub, open repository Settings > Secrets and variables > Actions > Variables. Create SUBTOTAL_MONITOR_ORIGIN with the same origin. Use the Variables tab. No credentials belong in this value.
7. After the workflow is on master, open Actions > Subtotal uptime > Run workflow. Confirm the check succeeds. Enable failed workflow notifications in your GitHub account and verify receipt with a controlled failed manual run if desired. The scheduled job runs at minute 17 of each hour when configured. Schedules may be delayed. Review Actions usage against your plan.
8. The probe verifies both JSON health and homepage HTML without following redirects. If deployment protection blocks access, keep protection in place and leave the public probe disabled until access is resolved. No bypass token is included.

## What the data means

- The endpoint is an application liveness check. It cannot establish that Clerk, Supabase or Resend is available. Use a signed-in smoke test after deployment.
- View counts measure transitions between known screen categories. They skip unknown pages and consecutive views of the same category. They cannot identify people or unique visitors. Browser reports can be spoofed. Treat them as diagnostic signals only.
- Reporting uses fixed fields, without raw exception messages, stack traces, queries, email addresses or subscription IDs. Browser requests omit cookies and referrers. Vercel and other infrastructure may independently collect request metadata. The existing admission control uses a keyed network-address hash and a separate 60-per-minute production bucket. Each admitted event requires a limiter call. Browser privacy signals do not suppress server operational errors.
- The server switch stops logging and returns 404 for the collector. Turn off the browser switches and rebuild to stop outgoing requests. Delete the GitHub variable to pause scheduled probes. No data rollback is required.
- This setup uses runtime log retention and workflow notifications. It does not provide long-term history, stack traces, external paging or a dedicated analytics dashboard.

## References

[Vercel Runtime Logs](https://vercel.com/docs/logs/runtime) · [GitHub scheduled workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
