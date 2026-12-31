# Subtotal

Track recurring charges, trials and projected costs in a calendar. Try the sample at `/demo`, keep a guest list in this browser at `/app`, or sign in to sync an account. Scheduled charges are estimates. Subtotal does not check bank payments.

## Run locally

Use Node 24 and pnpm 11.25.0. From the repository root run

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:3000](http://localhost:3000). The guest list and demo need no provider keys. For Clerk, start with [Phase 29 setup](docs/phase-29-clerk.md). For legacy authentication use a dedicated development or staging project and follow [sign-in setup](docs/phase-20-setup.md) and [account exit](docs/phase-24-account-exit.md). For Phase 28 and later, also follow [internal account identity](docs/phase-28-identity.md). Keep keys out of Git, screenshots, logs and PRs.

For HTTPS deployments, apply the [Phase 30 database migration and request limits](docs/phase-30-hardening.md) before deploying the app.

## Verify a candidate

Use a fresh checkout without real credentials. The Playwright configuration starts the production build on loopback port 3100 and a test provider uses port 3117. Stop other servers using those ports first.

```sh
pnpm check
pnpm build
pnpm exec playwright install chromium
SUBTOTAL_CAPTURE=1 pnpm exec playwright test --workers=1 --forbid-only --reporter=list,html
```

Run the database suite as a non-root user with PostgreSQL 17 and dblink installed. On a Mac with Homebrew use

```sh
brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
bash tests/database/run.sh
```

The runner creates and removes a private cluster. Never apply fixture SQL to a hosted project. The [verification workflow](.github/workflows/release.yml) runs both suites without hosted secrets and retains browser evidence for seven days. Use the [acceptance matrix](docs/release.md) for outstanding checks.

## Release procedure

For the Vercel-only staging deployment with Clerk and no custom domain, follow the [Phase 34 walkthrough](docs/phase-34-vercel.md). The legacy Supabase Auth and future public-domain release steps below are not required for this deployment.

### 1. Separate environments

Use a stable HTTPS staging domain and a separate production domain, each with its own dedicated hosted Supabase project and Google OAuth web client. Use a server deployment with Node 24, not a static export. On Vercel, keep production promotion and automatic deployments under review before pushing or merging. A Git push may start deployment independently of GitHub Actions.

Replace all four example origins below. The command prints public settings only and makes no changes.

```sh
node scripts/callbacks.mjs \
  https://stage.example.org https://stage-ref.supabase.co \
  https://app.example.org https://live-ref.supabase.co
```

For each output block, use only its matching project.

1. Scope the four [.env.example](.env.example) variables to the trusted staging branch or Production. Use the two printed origins and the corresponding project's publishable and server-only secret keys. Never expose either environment's secrets to untrusted PR previews.
2. In Supabase Authentication, set Site URL to SUBTOTAL_ORIGIN. Allow the exact supabaseRedirect ending in `/auth/callback`. Keep local returns out of production. Enable email and Google. Confirm the email template preserves the requested return URL.
3. In the Google web client, set the authorized JavaScript origin to SUBTOTAL_ORIGIN. Confirm googleRedirect matches the callback displayed in Supabase, ending in `/auth/v1/callback`. Register it in Google. Enter the client ID and secret in the matching Supabase Google provider panel.
4. Verify the two project references independently against the dashboards. The generator checks strings only. It cannot verify project ownership, credentials or provider settings. Rebuild the trusted candidate after changing runtime settings.

### 2. Back up and migrate

- Identify the exact commit, current deployment, target project, operator and maintenance window. Record a restorable database backup ID, time and retention deadline. If the project lacks a usable backup, stop before migrations.
- Rehearse restoration into an isolated project. Disable outbound mail and external integrations. Check applied versions, owner isolation, record counts and a representative workspace. Keep credentials and provider configuration in the approved secret store. A database backup alone does not capture every external setting.
- Export guest and account JSON separately from Settings. Keep files private. Check a restore in a disposable browser profile, including prices, dates and counts. Export or reconcile pending edits with their original owner before changing versions. A subscription export cannot recover an Auth identity.
- Follow [migration setup](docs/phase-20-setup.md#3-apply-the-account-migrations-to-the-fresh-staging-database) in a fresh CLI directory per environment. Review the linked project, migration list and dry run before applying missing versions in order through `20261230000100_internal_identity.sql`. Never reset a shared database or replay an applied migration. Stop on drift. Follow the [Phase 28 maintenance window](docs/phase-28-identity.md#apply-safely-on-staging); the older application is not compatible with newly allocated owner IDs.
- Verify staging first. Production migrations require separate authorization and a verified production backup. Recheck remote history after the approved push.

### 3. Approve and monitor

Require green application and database jobs for the exact candidate, completed [walkthrough](docs/release.md), and explicit approval from the release owner before any production write or publication. Record the approver, commit, time and rollback build. A merge is not deployment authorization. After an approved deployment, check guest access, sign-in, callback failures, workspace reads, pending edits and error rates. Keep destructive acceptance tests on disposable staging accounts.

### 4. Roll back

If sign-in fails, data crosses owners or writes stop reconciling, pause rollout. Restrict affected writes at the hosting layer and preserve logs without tokens. Restore the last verified compatible deployment (Phase 28 or later after the identity migration), check its environment bindings and repeat read-only smoke checks. Keep applied migrations in place. Reconcile schema drift with a reviewed forward migration. A database restore requires a separate recovery decision and reconciliation of writes since the backup.

Do not send offline users to a version unable to drain their queues. Preserve deletion locks and use a compatible build to [resume cleanup](docs/phase-24-account-exit.md#interrupted-cleanup). Never promise recovery of a deleted identity. Reopen writes only after verifying ownership, revision handling and session boundaries.

[Requirements](SUBTOTAL.md) · [Contributing](CONTRIBUTING.md) · [Supabase redirects](https://supabase.com/docs/guides/auth/redirect-urls) · [Google OAuth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Database backups](https://supabase.com/docs/guides/platform/backups) · [Vercel rollback](https://vercel.com/docs/instant-rollback)
