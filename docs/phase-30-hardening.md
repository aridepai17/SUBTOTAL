# Phase 30 - Production hardening

Use a staging project first. PR #27 must already be on master. This change keeps the selected auth provider. It adds a database migration and requires a server-only Supabase secret for HTTPS account routes, including legacy sign-in. No new npm packages or external rate-limit service are needed.

## Apply on macOS

Download subtotal-phase-30.patch to Downloads. Skip this block if already on the patched branch. Inspect local changes if the chain stops. Do not reset your work.

```bash
cd ~/Projects/SUBTOTAL &&
git status --short &&
test -z "$(git status --porcelain)" &&
git fetch origin --prune &&
git switch master &&
git merge --ff-only origin/master &&
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/master)" &&
git switch -c feature/production-hardening &&
git am ~/Downloads/subtotal-phase-30.patch &&
git diff --check origin/master...HEAD &&
git log --oneline origin/master..HEAD
```

Use `git am --abort` only to unwind an interrupted application of this patch.

## Verify locally

Use Node 24, pnpm 11.25.0 and a clean checkout without live credentials. Stop servers using ports 3100 and 3117. Browser tests use the legacy provider fixture and mocked Clerk hooks.

```bash
cd ~/Projects/SUBTOTAL
pnpm install --frozen-lockfile &&
pnpm exec playwright install chromium &&
pnpm check &&
NEXT_PUBLIC_SUBTOTAL_AUTH=supabase pnpm build &&
NEXT_PUBLIC_SUBTOTAL_AUTH=supabase pnpm exec playwright test --workers=1
```

For a focused rerun after the fixture build:

```bash
pnpm exec vitest run tests/unit/hardening.test.ts tests/unit/clerk.test.ts
NEXT_PUBLIC_SUBTOTAL_AUTH=supabase pnpm exec playwright test tests/e2e/hardening.spec.ts --workers=1
```

The database runner creates a disposable PostgreSQL cluster. It must never run against hosted data.

```bash
brew list postgresql@17 >/dev/null 2>&1 || brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
bash tests/database/run.sh
```

## Deployment order

1. Confirm the staging project and a restorable backup. Use the same project as Phase 29. Keep its issuer, identity mappings and authentication settings unchanged.
2. In a temporary directory, inspect pending migrations. Replace YOUR_STAGING_REF with the project reference.

```bash
command -v supabase || brew install supabase/tap/supabase
supabase login
STAGING_DIR="$(mktemp -d)"
cd "$STAGING_DIR"
supabase init
mkdir -p supabase/migrations
cp ~/Projects/SUBTOTAL/supabase/migrations/*.sql supabase/migrations/
supabase link --project-ref YOUR_STAGING_REF
supabase migration list
supabase db push --dry-run
```

3. A Phase 29 project should show only 20261230000300_hardening.sql pending. Stop on drift. In the same terminal after confirming the target:

```bash
supabase db push &&
supabase migration list &&
cd ~/Projects/SUBTOTAL
```

4. Set SUBTOTAL_ORIGIN to the exact HTTPS origin without a trailing slash at build and runtime. Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY from the same project. Use the server-only sb_secret_ key. Retain the Phase 29 Clerk settings for Clerk deployments. Keep .env.local ignored. Never paste credentials into a PR.
5. Deploy the matching app after the RPC is available. For Vercel, expose the platform system environment variables so VERCEL=1 is present. Check that requests arrive directly via Vercel. A private staging host without Vercel shares one budget per route across all visitors and is unsuitable for public traffic without a trusted client-address integration.
6. Verify the public and account responses against the deployed origin. Replace the hostname below. A cookie-free session should return guest with HTTP 200 on a configured project.

```bash
SITE=https://YOUR-STAGING-HOST
curl -sS -D - -o /dev/null "$SITE/sign-in"
curl -i "$SITE/auth/session"
curl -i -X POST "$SITE/auth/workspace" \
  -H 'Origin: https://other.example' \
  -H 'Content-Type: application/json' \
  --data '{}'
```

Expect a frame denial, nosniff, no-referrer, permissions restrictions and HTTPS HSTS. The final command should return 403. Confirm Google, email codes, bot challenge, webhook signatures and logout with disposable accounts. Verify account A and B remain isolated across tabs, offline replay and import. Confirm a failed save keeps its draft. Exercise one valid workspace write before reopening traffic.

## Default budgets

These initial limits are engineering choices. Review request latency, shared-network traffic and 429/503 rates in staging before increasing traffic.

| Operation                 | Per fixed minute |
| ------------------------- | ---------------: |
| Legacy sign-in start      |               10 |
| Legacy callback exchange  |               30 |
| Session check             |              240 |
| Workspace read or batch   |              180 |
| Sign-out                  |               20 |
| Account deletion          |                5 |
| Committed edits per owner |              600 |

- Vercel requests use a keyed digest of route and platform address. The database stores no raw client IP. Shared networks share a budget. A new minute resets it, so short bursts can straddle a boundary. Expired buckets are removed in groups of up to 32 during subsequent calls. There is no scheduled purge on an idle database.
- The limiter makes an extra RPC per admitted route check. Missing credentials, invalid Vercel addresses or counter failures return 503. Rate limits return 429 and Retry-After. Direct Clerk requests and invalid webhook traffic still need provider and edge controls. This does not provide volumetric traffic protection.
- Local HTTP uses in-process counters. For a loopback database fixture the HTTP budgets are multiplied by ten because the entire suite shares a process. Local HTTP does not validate distributed admission. The database edit limit is unchanged.
- Only new operation receipts count against the owner. A failed batch rolls back atomically. A retry of a committed operation remains idempotent. A database throttle asks clients to wait 60 seconds. Save smaller batches if an edit exceeds the size cap.
- JSON auth and exit bodies accept up to 4 KiB. Workspace JSON accepts 2 MiB and 500 commands. The database accepts up to 4 MiB of normalized JSON per direct command or batch. Verification callbacks accept a code up to 2,048 characters. Signed deletion events accept 256 KiB. Guest backup files accept 8 MiB. Larger files need separate handling before import. Preserve the original file.
- The CSP covers framing, embedded objects and base URLs. Script and connection allowlists are deferred until Clerk's live origins and challenge flow have been verified. HSTS is scoped to the configured HTTPS host. Browsers can retain it for a year.

## Recovery and merge

On elevated 503s, check the project, service key, RPC grants and platform headers. If needed, roll back the application to Phase 29 while retaining the migration. Database caps still apply to older clients. Use a reviewed forward migration to adjust them. Do not drop the internal apply routine or reset a populated project.

After staging verification, push the feature branch and open a PR manually.

```bash
cd ~/Projects/SUBTOTAL &&
test "$(git branch --show-current)" = feature/production-hardening &&
test -z "$(git status --porcelain)" &&
git diff --check origin/master...HEAD &&
git push -u origin feature/production-hardening
```

Only after CI passes and GitHub shows the PR merged:

```bash
cd ~/Projects/SUBTOTAL &&
test -z "$(git status --porcelain)" &&
git fetch origin --prune &&
git switch master &&
git merge --ff-only origin/master &&
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/master)" &&
pnpm install --frozen-lockfile &&
git status --short --branch
```

Optional after a regular merge, use `git branch -d feature/production-hardening`. If Git refuses after a squash merge, retain the branch until you verify the result.

## References

- [Vercel request headers](https://vercel.com/docs/headers/request-headers)
- [Next.js response headers](https://nextjs.org/docs/app/api-reference/config/next-config-js/headers)
- [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)
