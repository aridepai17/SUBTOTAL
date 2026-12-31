# Phase 34 - Deploy Subtotal to Vercel

Goal: a stable Vercel HTTPS URL for end-to-end testing, not a public production launch. Keep the Clerk Development instance, an isolated Supabase staging project and email delivery disabled. No purchased domain, paid upgrade, DNS changes or Resend activation is required.

## 1. Sync and verify the candidate

Run in macOS Terminal. Proceed only on a clean working tree, and stop on any error.

```sh
cd ~/Projects/SUBTOTAL
git status --short
git fetch origin --prune
git switch master
git merge --ff-only origin/master
git status --short
git log -3 --oneline
pnpm install --frozen-lockfile
pnpm check
bash tests/database/run.sh
```

Use Node 24 and pnpm 11.25.0. For the offline browser run use a checkout with no live secrets in .env.local; keep the existing local secrets outside the checkout while testing. Do not copy them into test fixtures.

```sh
(
    export NEXT_PUBLIC_SUBTOTAL_AUTH=supabase
    export REMINDER_SEND_ENABLED=false
    export SUBTOTAL_OBSERVABILITY=false
    export NEXT_PUBLIC_SUBTOTAL_TELEMETRY=false
    export NEXT_PUBLIC_SUBTOTAL_ANALYTICS=false
    pnpm build &&
    pnpm exec playwright test --workers=1 --forbid-only
)
```

Confirm release verification is green on the exact master commit. If Phase 34 tooling is still on a branch, merge or fast-forward it only after checking the diff and tests. Connecting Git can trigger an automatic deployment, independently of Actions.

## 2. Prepare the existing Supabase staging project

Use the project you prepared in Phase 29 only if its data is disposable test data and it is integrated with the same Clerk Development instance. Otherwise create a separate staging project. Never migrate or reset a live project for this exercise.

Open the Supabase Dashboard and copy the reference and project HTTPS URL. Use an isolated CLI directory so that the current local Supabase link is not changed.

```sh
cd ~/Projects/SUBTOTAL
repo_root="$PWD"
stage_dir="$(mktemp -d)"
cd "$stage_dir"
supabase login
supabase init
mkdir -p supabase/migrations
cp "$repo_root"/supabase/migrations/*.sql supabase/migrations/
supabase link --project-ref YOUR_STAGING_REF
supabase migration list
supabase db push --dry-run
```

There are ten migrations at this phase. A new project should show all ten pending; a previously migrated project may show none. A Phase 31 database should show the Resend migration pending. Compare local and remote versions and contents; stop for unexplained drift, a wrong project, or an existing live workspace. Do not use migration repair or db reset. Review a backup before applying to any nonempty staging database. Only after the dry run is correct:

```sh
supabase db push &&
supabase migration list &&
cd "$repo_root"
```

The final migration is 20261231000200_resend.sql. No new schema is added in Phase 34.

In the Supabase SQL Editor, verify:

```sql
select issuer from public.subtotal_clerk_config;
select count(*) as existing_accounts from public.subtotal_accounts;
select count(*) as pending_deletions
from public.subtotal_workspaces where deletion_pending;
```

The issuer must match the development Clerk HTTPS issuer exactly. Do not overwrite an existing issuer. If absent and there are zero accounts, use the fresh-database instructions in [Phase 29](phase-29-clerk.md#5-pin-the-issuer-before-enabling-clerk-in-supabase). For existing accounts, stop and follow the supervised identity migration in that guide; never link accounts by email alone. Confirm Supabase third-party authentication is configured for that same Clerk instance with the authenticated role claim. Do not add the deprecated JWT template.

Use the staging project's publishable key and server secret key from Settings > API Keys. No database password is needed in Vercel.

## 3. Create the Vercel project

1. Sign in at [Vercel](https://vercel.com/dashboard) with your account. Use your existing personal team and eligible plan for noncommercial testing; no paid upgrade is required for the basic workflow.
2. Select Add New > Project and import aridepai17/SUBTOTAL via GitHub. If the repository is not listed, authorize the Vercel GitHub app for that repository only.
3. Select project name subtotal (or an available alternative), Next.js framework and the repository root. Use Node.js 24.x, as pinned by package.json. Set Build Command to pnpm build, leave Output Directory at the Next.js default, and use the lockfile with pnpm install --frozen-lockfile. Verify the build log actually uses pnpm 11.25.0. To pin the exact version, set ENABLE_EXPERIMENTAL_COREPACK=1 before the first build and confirm packageManager is respected. If Corepack fails, stop and review the build error rather than regenerating the lockfile.
4. For the initial import, leave real secrets unset. Keep the public auth mode at supabase and email disabled. The first deployment is an unconfigured guest-only shell; do not treat it as a successful signed-in deployment.
5. Once Vercel assigns the stable project domain, copy it from Settings > Domains. Use that exact URL (for example, https://subtotal-example.vercel.app), not a unique deployment URL, localhost, or an assumed project slug.
6. Under Settings > Git, set Production Branch to master. The Vercel environment named Production is being used as our stable staging host. It does not mean we are launching publicly.
7. Review Deployment Protection. Prefer access limited to your testing group. Standard Protection can leave the stable project domain public; do not mistake it for full private access. If your plan cannot protect the stable alias, keep the build strictly disposable, restrict Clerk sign-ups to approved testers if available, and do not share the URL or use real subscription data. Do not purchase a protection upgrade without a separate decision.
8. Deployment previews should not inherit the stable project's server secrets or Clerk credentials. Leave Preview and Development unset for this initial phase unless a separate, correctly pinned staging instance and origin is configured.

## 4. Add the environment variables

In Settings > Environment Variables, apply the following values to the Vercel environment named Production only. Use the actual stable project URL for SUBTOTAL_ORIGIN, with no trailing slash. Set sensitive fields in the Vercel dashboard, not in Git, chat, screenshots or terminal history.

| Variable                          | Value / source                                               | Secret |
| --------------------------------- | ------------------------------------------------------------ | ------ |
| SUBTOTAL_ORIGIN                   | https://YOUR-PROJECT.vercel.app                              | No     |
| NEXT_PUBLIC_SUBTOTAL_AUTH         | clerk                                                        | No     |
| NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY | Clerk Development pk_test_ key                               | No     |
| CLERK_SECRET_KEY                  | Same Clerk Development sk_test_ key                          | Yes    |
| CLERK_ISSUER                      | Exact https://...clerk.accounts.dev issuer                   | No     |
| CLERK_INSTANCE_ID                 | Same Clerk instance's ins_ ID                                | No     |
| CLERK_WEBHOOK_SIGNING_SECRET      | Signing secret for the new user.deleted endpoint; see step 5 | Yes    |
| SUPABASE_URL                      | https://YOUR-STAGING-REF.supabase.co                         | No     |
| SUPABASE_PUBLISHABLE_KEY          | Same staging project's sb_publishable_ key                   | No     |
| SUPABASE_SECRET_KEY               | Same staging project's sb_secret_ key                        | Yes    |
| REMINDER_SEND_ENABLED             | false                                                        | No     |
| SUBTOTAL_OBSERVABILITY            | true                                                         | No     |
| NEXT_PUBLIC_SUBTOTAL_TELEMETRY    | true                                                         | No     |
| NEXT_PUBLIC_SUBTOTAL_ANALYTICS    | false                                                        | No     |

Leave REMINDER_CRON_SECRET, RESEND_API_KEY, RESEND_FROM and RESEND_WEBHOOK_SECRET unset in this phase. Do not schedule the mail worker. If a staging sender was previously installed, verify it is disabled. Do not copy the entire .env.local: its origin is likely localhost. Public NEXT_PUBLIC settings are compiled at build time, so every change requires a new build.

Do not add VERCEL or x-vercel-forwarded-for as user settings. Vercel supplies those automatically. The production rate limiter uses the trusted forwarding IP and the Supabase server secret; a missing migration or secret typically produces 503.

## 5. Configure Clerk for the stable origin

Use the existing Clerk Development instance, not a new production instance. Clerk production keys require a custom domain with DNS records; our Vercel-only phase uses Development keys. Review the existing Email code and Google settings (Phase 29). If you have custom Google credentials, the OAuth callback is the one displayed in Clerk, not a Supabase Auth callback. The app's own return route is /sso-callback.

In Clerk's Paths settings, where absolute URLs are requested, use the stable Vercel origin with /sign-in and /sign-up. If origin/redirect restrictions are enabled, authorize the exact stable origin; do not use wildcard preview domains or relax existing security policies. The app validates the Clerk authorized party (azp), issuer and subject. Supabase's legacy /auth/callback and Google provider do not need modification for Clerk mode.

In Clerk > Webhooks, add an endpoint at:

```text
https://YOUR-PROJECT.vercel.app/api/webhooks/clerk
```

Subscribe only to user.deleted. Copy the endpoint signing secret and instance ID to Vercel. If Vercel protection intercepts the webhook, keep protection enabled and configure a supported narrowly scoped webhook bypass if available. Do not turn off verification or put the bypass secret into the repository. If no secure webhook access is available, account-deletion verification remains blocked; do not test it with a real account.

## 6. Redeploy

From the Vercel Deployments tab, redeploy the candidate after saving every environment variable. Verify the commit is the intended master SHA and status is Ready. Use the stable domain, not the transient deployment hostname. Review the function and build logs. Remember the anonymous first build is not the configured candidate; don't roll back to it and declare recovery.

## 7. Smoke test

Replace the placeholder URL. Run from the repository with Node 24.

```sh
export SUBTOTAL_MONITOR_ORIGIN=https://YOUR-PROJECT.vercel.app
curl --fail --silent --show-error "$SUBTOTAL_MONITOR_ORIGIN/api/health"
node scripts/uptime.ts --staging
```

The staging mode checks health, the homepage, a guest session and origin enforcement. The two anonymous POST requests send an empty object that cannot revoke a session. It does not authenticate or mutate subscription data. It requires a reachable stable URL. If protection blocks it, do not disable protection just to pass the probe; test via an authorized browser and record the limitation. This test cannot verify a real Clerk login; the next checks are mandatory.

In a fresh browser session on the stable URL:

- Landing, demo, Calendar, Subscriptions, Insights and Settings render at desktop and mobile widths. Check dark mode and keyboard interaction.
- Add a guest plan; reload; edit and delete the disposable plan.
- Sign in using Google, then separately test email code (use only mailboxes you control).
- Confirm the account menu shows the correct name/avatar or fallback and Settings belongs to the signed-in account.
- Add a disposable cloud plan, refresh and verify it persists in a second authorized browser. Sign out and back in; do not expose data while signed out.
- Sign in with an independent test account and verify the first account's plans are absent. Test guest import using disposable data.
- Check /auth/session returns a member only while signed in and a guest when signed out. Do not paste its response into a public report.
- Check runtime logs for unexpected 403, 429, 503 and provider errors. Confirm mail sending remains disabled and no worker is scheduled for the staging host.
- Run account deletion only for a disposable account when the signed webhook is reachable. Confirm the Clerk dashboard delivery succeeds and the workspace is removed. Do not disable signed webhook validation.

When the stable alias is reachable by an unauthenticated probe, set GitHub repository Settings > Secrets and variables > Actions > Variables > SUBTOTAL_MONITOR_ORIGIN to the stable URL. Run Actions > Subtotal uptime manually. If protection blocks the job, leave this variable unset; use authorized checks instead. The existing hourly check stays liveness-only.

## 8. Deployment is not public launch

Record the stable URL, Git commit SHA, migration list, Vercel Ready status, webhook delivery result and smoke outcomes privately. Store no credentials, subscription data or raw identity responses in evidence.

Stop promotion if any ownership, sign-in, deletion or persistence test fails. Restrict access to the affected host and redeploy a known-compatible verified build; do not roll back or reset database migrations. Changes to Clerk identity configuration are not reversed by Vercel deployment rollback.

Phase 34 is complete only when the configured build is Ready and live staging verification passes. Phase 35 will exercise full end-to-end paths on the deployed URL; Phase 36 will resolve the resulting UI/UX and functionality issues. Public domain, live Clerk keys, production user onboarding, and real reminder delivery remain deferred.

## Official documentation

- [Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github)
- [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build)
- [Environment variables](https://vercel.com/docs/environment-variables)
- [Deployment protection](https://vercel.com/docs/deployment-protection)
- [Deploy Clerk to Vercel](https://clerk.com/docs/guides/development/deployment/vercel)
- [Clerk environment strategy](https://clerk.com/docs/guides/development/managing-environments)
