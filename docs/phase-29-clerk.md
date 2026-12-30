# Subtotal | Phase 29 - Clerk setup for macOS

Start with a Clerk **Development** instance and a **separate hosted Supabase staging project**. You can run the app on your Mac before Vercel. Clerk handles sign-in and sessions. Supabase keeps subscriptions, history, receipts, preferences and row-level security (RLS). The app defaults to Phase 28 until you switch it. No production changes are needed for this walkthrough.

## 1. Apply the four commits

Download subtotal-phase-29.patch into Downloads. Skip this block if you already applied it. These commands stop at a dirty working tree, a non-fast-forward or an existing branch. Run each block only after the previous one succeeds.

```bash
cd ~/Projects/SUBTOTAL &&
git status --short &&
test -z "$(git status --porcelain)" &&
git fetch origin --prune &&
git switch master &&
git merge --ff-only origin/master &&
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/master)" &&
git switch -c feature/clerk-auth &&
git am ~/Downloads/subtotal-phase-29.patch
```

If Git reports an interrupted patch, inspect with `git am --show-current-patch=diff`. Use `git am --abort` to undo that in-progress application. Do not reset master. Check that Phase 28 is merged before retrying.

```bash
git log -4 --oneline
git diff --check origin/master...HEAD
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
```

Use Node 24 with pnpm 11.25.0. If needed, run `fnm install 24 && fnm use 24 && npm install --global pnpm@11.25.0`. The lockfile includes @clerk/nextjs 7.15.3.

## 2. Run the offline checks before adding keys

Use a checkout without real provider settings. Stop any dev server first. The browser suite expects the Phase 28 fixture server on ports 3100 and 3117. Its two new form tests inject test actions only in Playwright.

```bash
cd ~/Projects/SUBTOTAL
pnpm check &&
NEXT_PUBLIC_SUBTOTAL_AUTH=supabase pnpm build &&
NEXT_PUBLIC_SUBTOTAL_AUTH=supabase pnpm test:e2e --workers=1
```

For the PostgreSQL tests, install PostgreSQL 17 if missing. The runner starts a disposable cluster and needs no project keys.

```bash
brew list postgresql@17 >/dev/null 2>&1 || brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
bash tests/database/run.sh
```

## 3. Create the Clerk instance

1. Open [Clerk Dashboard](https://dashboard.clerk.com/), choose **Create application**, name it **Subtotal**, select **Email** and **Google**, and create it. Stay in **Development**.
2. In **Configure**, open the authentication settings for email, phone and username. Require email, verify it at sign-up with **Email verification code**, and enable **Email code** for sign-in. Disable password for this dedicated passwordless app. Leave names, phone and username optional. Keep bot protection enabled.
3. Under **SSO connections** or social connections, enable **Google** for sign-in and sign-up. Use Clerk's development credentials where available. For your own OAuth credentials, use a Web application client in Google Cloud, copy the exact authorized redirect URI shown by Clerk and save the client ID and secret in Clerk. Add test users if Google's consent screen is in testing. The Google redirect goes to Clerk. Clerk returns to Subtotal at /sso-callback.
4. Use a single active session per browser. This custom UI supports Google and email codes. Mandatory MFA, organization selection, password resets and other session tasks need additional screens. Do not weaken an existing deployment's policy to use this build.
5. Under **API keys**, copy the development publishable key and secret key into a password manager. In **Integrations**, choose **Supabase** and activate the integration. Copy the Clerk domain. If it reads `example.clerk.accounts.dev`, your issuer is `https://example.clerk.accounts.dev` with no trailing slash. Use the real value everywhere below. Keep the integration's authenticated role claim. Skip the deprecated JWT template and do not share a Supabase JWT secret.
6. For application paths, use `http://localhost:3000/sign-in` and `http://localhost:3000/sign-up` if prompted. The app sets both paths and sends sign-out back to the home page.

## 4. Prepare Supabase

1. Open [Supabase Dashboard](https://supabase.com/dashboard). Create a fresh staging project, save its database password, then copy the project reference and URL from **Connect**. Under **Project Settings > API Keys**, get a publishable key and a separate server secret key. Use the same project for both. Keep the Data API enabled.
2. For an existing project, restrict access and stop writes, including older deployments, before cutover. Verify a restorable backup and review all existing owners first. Reconcile pending edits while legacy sign-in still works. Check for pending deletions. Do not delete legacy users or reset the database.
3. Install the CLI and inspect the target from an isolated directory. Replace YOUR_STAGING_REF first. Enter the database password at the prompt.

```bash
command -v supabase || brew install supabase/tap/supabase
supabase login
cd ~/Projects/SUBTOTAL
STAGING_DIR="$(mktemp -d)"
cd "$STAGING_DIR"
supabase init
mkdir -p supabase/migrations
cp ~/Projects/SUBTOTAL/supabase/migrations/*.sql supabase/migrations/
supabase link --project-ref YOUR_STAGING_REF
supabase migration list
supabase db push --dry-run
```

A fresh project should show seven migrations. A Phase 28 project should show only **20261230000200_clerk.sql** pending. Stop if migration history has drifted or the project is wrong. After checking the target, run in the same directory:

```bash
supabase db push &&
supabase migration list &&
cd ~/Projects/SUBTOTAL
```

## 5. Pin the issuer before enabling Clerk in Supabase

In the staging **SQL Editor**, check the current state.

```sql
select issuer from public.subtotal_clerk_config;
select count(*) as existing_accounts from public.subtotal_accounts;
select count(*) as pending_deletions from public.subtotal_workspaces where deletion_pending;
```

An existing issuer must already match exactly. Never overwrite it to switch environments. Finish any pending deletion before linking. For a fresh database with zero accounts and no issuer, replace the example value and run once:

```sql
insert into public.subtotal_clerk_config(issuer)
values ('https://YOUR-INSTANCE.clerk.accounts.dev');
```

**This insert immediately turns off Supabase Auth owner lookup for the whole project.** If there are existing users, use the following transaction instead.

### Existing accounts only

Before enabling any Clerk login to Subtotal, independently verify control of both identities, pre-create the intended Clerk users under controlled access and review each pair. Get the exact Clerk ID from Users and obtain the internal UUID from this private operator query using the verified old Auth UUID:

```sql
select id as internal_owner from public.subtotal_accounts
where supabase_user_id = 'VERIFIED_OLD_AUTH_UUID'::uuid;
```

Do not link by email. A first unlinked visit provisions a new owner. If that has already happened, stop for manual reconciliation. Do not reassign or delete either workspace. With a reviewed mapping for every old account, run the following as the database operator in one transaction, repeating the bind statement per owner:

```sql
begin;
insert into public.subtotal_clerk_config(issuer)
values ('https://YOUR-INSTANCE.clerk.accounts.dev');
select public.subtotal_clerk_bind(
    'https://YOUR-INSTANCE.clerk.accounts.dev',
    'user_REPLACE',
    'INTERNAL_OWNER_UUID'::uuid
);
do $$
begin
    if exists (
        select from public.subtotal_accounts a
        left join public.subtotal_clerk_bindings b on b.owner_id = a.id
        where a.supabase_user_id is not null and b.owner_id is null
    ) then raise exception 'Unlinked legacy owners'; end if;
end
$$;
commit;
```

A failed transaction must be rolled back. Resolve the mapping before proceeding. The internal UUID and browser queue keys stay unchanged. This is a supervised migration. It provides no self-service linking screen.

### Both paths

In Supabase **Authentication > Sign In / Providers**, add **Clerk** under third-party auth. Paste the Clerk domain displayed by the integration and save. Use a separate instance and project for production. Avoid enabling additional token providers on this project.

## 6. Configure local keys and deletion events

```bash
cd ~/Projects/SUBTOTAL
cp -n .env.example .env.local
git check-ignore .env.local
open -e .env.local
```

The ignore check must print .env.local. Edit existing entries in place. Use plain text and replace every placeholder. The two NEXT_PUBLIC values are browser-visible. Never put a secret in them.

```dotenv
SUBTOTAL_ORIGIN=http://localhost:3000
NEXT_PUBLIC_SUBTOTAL_AUTH=clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_REPLACE
CLERK_SECRET_KEY=sk_test_REPLACE
CLERK_ISSUER=https://YOUR-INSTANCE.clerk.accounts.dev
CLERK_INSTANCE_ID=ins_REPLACE
CLERK_WEBHOOK_SIGNING_SECRET=whsec_REPLACE
SUPABASE_URL=https://YOUR_STAGING_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE
SUPABASE_SECRET_KEY=sb_secret_REPLACE
```

Clerk needs an HTTPS endpoint for deletions. Use a private staging app with the webhook path publicly reachable or a temporary tunnel to an isolated local production build with disposable data. A tunnel exposes the forwarded port. Never tunnel a development server with sensitive data.

1. If using ngrok, install with `brew install ngrok`, authenticate using the private setup instructions in your [ngrok account](https://dashboard.ngrok.com/get-started/setup/macos), then run `ngrok http 3000` in another terminal. Keep it open only during the check. The local browser continues to use localhost.
2. In Clerk **Webhooks**, add an endpoint at `https://YOUR-TUNNEL-HOST/api/webhooks/clerk`. Subscribe to **user.deleted** only. Copy its signing secret to CLERK_WEBHOOK_SIGNING_SECRET.
3. Set CLERK_INSTANCE_ID to the exact instance ID from your development instance. You can also read the top-level instance_id on an actual event in Clerk's webhook message log after deleting a disposable, unlinked development user. Do not use an application ID, an example event's fake ID or a user ID. If the first delivery failed during setup, resend it after restarting.
4. Save .env.local. Restart after changes. Rebuild after changing public variables. Use a stable webhook URL in deployed environments and update the endpoint whenever the tunnel host changes.

## 7. Run the Clerk build

```bash
cd ~/Projects/SUBTOTAL
pnpm build && pnpm start --port 3000
```

In another terminal:

```bash
cd ~/Projects/SUBTOTAL
curl -fsS http://localhost:3000/auth/session
node tests/clerk-smoke.mjs http://localhost:3000
open http://localhost:3000/sign-up
open http://localhost:3000/sign-in
```

A clean session returns guest. The smoke test checks both themes, narrow screens, safe return links, enabled controls and empty-email validation. It never sends email. For normal editing after closing the tunnel and stopping the production server with Control-C, use `pnpm dev`. Use localhost throughout. A different hostname or port changes the authorized origin.

### Staging acceptance checklist

- Create a disposable account with email. Try a wrong code, request another after 60 seconds, then complete verification. Verify one owner and a usable calendar. Sign out and sign back in. Check that a second tab loses account access.
- Test Google from both pages, including cancel and Back. Start at /sign-in?next=/app/settings and confirm the final destination. Check dark, light and system mode on mobile and desktop.
- Add a guest plan, sign in, review the import and check that demo plans stay separate. Save a plan, refresh, reconnect after an offline edit and confirm the same owner, history and preferences. If migrating, compare against the pre-cutover snapshot.
- Use a second browser profile with a different account. Confirm each sees only its own plans. A revoked session must no longer write through the app. A temporary network failure must preserve open drafts.
- Delete only a disposable test account. After ten minutes a fresh sign-in is required. Sign out, sign back in, type DELETE and confirm. Check Clerk Users, webhook deliveries and the affected Supabase rows. Replay the signed event and verify the other user is unchanged. Also test a disposable deletion initiated directly in Clerk.
- Check the webhook log for failed responses. A 400 suggests signature or instance mismatch. A 503 may indicate missing configuration or a failed database call. If the Clerk user still exists, retry deletion after verifying the session. If Clerk already removed the user, replay its verified event. Never clear a pending deletion by hand to resume writes.

## 8. Rollout, rollback and PR

Before retiring legacy Auth, verify every binding and keep a recovery plan. On a dedicated project disable legacy sign-in and retire old Supabase Auth identities separately after confirming their links and backups, before reopening public access. Unlinked identity deletion can still remove the associated workspace. Clerk deletion cleans up the Subtotal owner and workspace but does not call the old Supabase Auth admin API. A hash of the retired issuer and subject prevents accidental recreation.

Before issuer activation the legacy build remains usable. After activation, changing the app flag alone cannot restore access. Restrict writes and fix forward with the matching Clerk configuration. If recovery requires a backup, reconcile writes made since that backup first. Pin a single app origin per deployment and recheck OAuth, webhook delivery, session latency and Clerk API limits before launch. Direct Data API requests rely on Supabase JWT expiry and RLS. The extra active-session lookup applies to Subtotal routes.

After the checks, review the changes and push only your feature branch:

```bash
cd ~/Projects/SUBTOTAL &&
test "$(git branch --show-current)" = feature/clerk-auth &&
test -z "$(git status --porcelain)" &&
git diff --check origin/master...HEAD &&
git log --oneline origin/master..HEAD &&
git push -u origin feature/clerk-auth
```

Open the PR yourself with base master and compare feature/clerk-auth. After GitHub confirms the merge and CI passes, update your Mac:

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

Optional after a normal merge, run `git branch -d feature/clerk-auth`. If Git refuses after a squash merge, keep the branch until you verify the merged diff. Avoid force deletion.

## References

- [Clerk Next.js quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart)
- [Clerk integration with Supabase](https://clerk.com/docs/guides/development/integrations/databases/supabase)
- [Supabase third-party auth](https://supabase.com/docs/guides/auth/third-party/clerk)
- [Clerk webhook verification and local testing](https://clerk.com/docs/guides/development/webhooks/syncing)
