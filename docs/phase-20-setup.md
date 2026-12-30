# Subtotal · Phase 20 sign-in setup

Start here after applying the patch to `feature/release`. These steps use macOS, Node 24, pnpm and a fresh hosted Supabase staging project. You can complete local sign-in before creating any Vercel deployment. Keep your existing guest subscriptions in their original browser profile.

## 1. Create a staging project

1. Open [Supabase](https://supabase.com/dashboard) and sign in. Choose your organization or create one.
2. Select **New project**. Name it **subtotal-staging**. Generate a strong database password and store it in your password manager. Choose a nearby available region. Review the plan and cost before creating the project.
3. Wait for the database to finish provisioning. Open **Connect**. Copy the project URL and the **publishable** key beginning with `sb_publishable_`. If necessary, open **Project Settings → API Keys** and create a publishable key.
4. Your project reference is the part before `.supabase.co` in the standard project URL. For example, `https://abc123.supabase.co` has reference `abc123`. Use your actual values throughout.
5. Keep the database password, secret keys, Google client secret, email links, session cookies and authorization codes private. Sign-in uses the publishable key. Account deletion requires the separate server-only key described in [Account exit](phase-24-account-exit.md). You do not need to send any credentials to ChatGPT.

## 2. Configure your Mac

From Terminal, open the checked-out project and install the locked dependencies.

```bash
cd ~/Projects/SUBTOTAL
git branch --show-current
pnpm install --frozen-lockfile
cp -n .env.example .env.local
open -e .env.local
```

The branch should be `feature/release`. The copy command preserves an existing file. If you already have local settings, edit just the three entries below. Use plain text. Replace both placeholders, remove any trailing slash and save.

```dotenv
SUBTOTAL_ORIGIN=http://localhost:3000
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

Run `git check-ignore .env.local`. It should print `.env.local`. Only the empty template belongs in Git. Restart the development server after changes. Use `localhost` consistently throughout the browser flow. A different port or hostname requires matching changes to the origin and callback settings.

## 3. Apply the account migrations to the fresh staging database

If this project already contains all six migrations, skip to step 4. If you previously pasted SQL into the dashboard, inspect the migration history before applying anything. Never reset a populated database for this setup.

Install the CLI if it is missing, then authenticate.

```bash
brew install supabase/tap/supabase
supabase login
```

Use a temporary directory to keep generated CLI files and the staging link out of the repository. Run the following commands in the same terminal window. Replace YOUR_PROJECT_REF before running them.

```bash
cd ~/Projects/SUBTOTAL
STAGING_DIR="$(mktemp -d)"
cd "$STAGING_DIR"
supabase init
mkdir -p supabase/migrations
cp ~/Projects/SUBTOTAL/supabase/migrations/*.sql supabase/migrations/
supabase link --project-ref YOUR_PROJECT_REF
supabase migration list
supabase db push --dry-run
```

If asked, enter the staging database password at the CLI prompt. Check the linked project and pending files before writing. A fresh staging project should show these migrations in order.

1. `20261229000100_account_tables.sql`
2. `20261229000200_account_api.sql`
3. `20261229000300_website_addresses.sql`
4. `20261229000400_account_batch.sql`
5. `20261229000500_account_exit.sql`
6. `20261230000100_internal_identity.sql`

Compare remote history against these versions. Apply only missing migrations in order. For an existing project, follow the [Phase 28 maintenance procedure](phase-28-identity.md#apply-safely-on-staging) before applying the identity migration.

If the target is wrong, a migration is unexpected or history conflicts, stop before the push. Never run files from `tests/database` against Supabase.

```bash
supabase db push
supabase migration list
cd ~/Projects/SUBTOTAL
```

Confirm all six versions appear in remote history. In Table Editor, look for the seven tables beginning with `subtotal_`. The app checks the signed-in user's snapshot. The first authenticated workspace read creates an empty list. Adding browser subscriptions requires a separate decision.

## 4. Register the application callback

In **Supabase → Authentication → URL Configuration**, set the Site URL to `http://localhost:3000` for the initial local test. Add this exact URL under **Redirect URLs** and save.

```text
http://localhost:3000/auth/callback
```

Keep these addresses separate.

| Setting                                            | Local development                                       | Staging example                                   |
| -------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| App origin and Google authorized JavaScript origin | `http://localhost:3000`                                 | `https://your-staging-host.example`               |
| Supabase allowed return URL                        | `http://localhost:3000/auth/callback`                   | `https://your-staging-host.example/auth/callback` |
| Google authorized redirect URI                     | `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback` | Same when using the same staging Supabase project |

Google returns to Supabase first. Supabase returns to the application second. Copy the Google redirect URI directly from the Supabase Google provider panel if you use a custom domain.

## 5. Enable and test email links

1. In **Authentication → Sign In / Providers**, enable Email and allow new users to sign up for the staging test. Keep email confirmation enabled.
2. In **Authentication → Email Templates** check both **Confirm signup** and **Magic Link**. Use the default hosted verification links using `{{ .ConfirmationURL }}`. For example, the link can be `<a href="{{ .ConfirmationURL }}">Sign in to Subtotal</a>`. A numeric OTP alone will not work with this form. This build expects the hosted verification redirect with a PKCE code.
3. Test first with the email associated with your Supabase organization. Default SMTP is restricted to team addresses and has low sending limits. For other testers, configure custom SMTP with a verified sender under Authentication email settings. Keep SMTP credentials in Supabase.
4. Start the app and leave this terminal running.

```bash
cd ~/Projects/SUBTOTAL
pnpm dev
```

5. Open [Settings](http://localhost:3000/app/settings) and choose **Sign in**. Enter the team email and click **Send sign-in link** once. Check the address, countdown and **Change email** option.
6. Open the most recent message in the same browser profile and device. If your mail app opens another browser, copy the link privately into the original profile. An in-app mail browser or incognito window has different cookies.
7. Expect Settings to reopen with a signed-in notice. Refresh. Open **Account → Sign out**. Confirm guest subscriptions remain intact. Check **Authentication → Users** for the account. A signed-in identity does not imply a cloud backup.
8. Reopen the used link after signing out. Verify that it does not create another session. Also visit [the callback without a code](http://localhost:3000/auth/callback) and confirm a fresh link can be requested.

## 6. Configure Google

1. Open [Google Cloud Console](https://console.cloud.google.com/). Create or select a staging project. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview) and select **Get started** if prompted.
2. Under **Branding**, enter Subtotal, a support email and a developer contact. Under **Audience**, choose External if you use personal Gmail. Keep the application in testing and add your Google account under **Test users**. An internal audience is limited to your organization.
3. Under **Data Access**, include only `openid`, `userinfo.email` and `userinfo.profile`. Subtotal needs no access to your Google Calendar.
4. In Supabase, go to **Authentication → Sign In / Providers → Google**. Copy the callback URL displayed there.
5. In [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients), create a client of type **Web application**. Name it **Subtotal staging web**. Under **Authorized JavaScript origins** add `http://localhost:3000`. Under **Authorized redirect URIs** paste the Supabase callback from step 4, ending in `/auth/v1/callback`.
6. Create the client. Save the client ID and secret securely. In Supabase's Google panel enable the provider, paste both values and save. Leave nonce checks enabled. The Google secret stays in the provider dashboard.
7. Open [Sign-in for Insights](http://localhost:3000/sign-in?next=/app/insights). Click **Continue with Google**. Cancel at the consent screen, check that guest access remains available, then retry and accept. Expect Insights to open. Reload and sign out.

## 7. Test a hosted preview

1. After pushing the branch, open your existing Vercel project. Choose a stable Preview branch URL or staging domain for `feature/release`. If you do not have a hosted deployment yet, local tests still work. Do not point a public production domain at the test database.
2. In **Settings → Environment Variables**, add the three variables from step 2 to **Preview**, scoped to the staging branch where possible. Change only `SUBTOTAL_ORIGIN` to the exact HTTPS preview origin with no trailing slash.
3. In Supabase URL Configuration set Site URL to that staging origin, add the exact staging origin followed by `/auth/callback`, and keep the local return URL for development. Avoid broad wildcard rules.
4. Add the staging HTTPS origin under the Google web client's JavaScript origins. Keep the Google redirect URI pointing to the same Supabase project. Save.
5. Redeploy the preview after changing environment variables. Open it in the same browser profile you use for testing. If deployment protection is enabled, authenticate to the preview first.
6. Repeat both provider tests on staging. Record the date, deployment and pass/fail results in your PR. Do not paste full callback URLs, email links, tokens or private account data.

## 8. Phase 20 acceptance checklist

- [ ] Invalid email receives focus. Sending a message alone leaves the browser signed out.
- [ ] A real email link signs in, restores the original screen and survives reload.
- [ ] A real Google cancellation returns to sign-in. Retry succeeds.
- [ ] Missing, expired and replayed codes do not create sessions. For expiry, wait past the configured lifetime of a fresh unused link.
- [ ] Visiting `/sign-in?next=https://example.org` and signing in returns to the local calendar.
- [ ] Sign-out survives refresh. Back does not restore an authenticated identity.
- [ ] The original guest list survives cancellation and sign-out. Demo examples remain separate.
- [ ] Account access succeeds on staging without a retry notice. No subscription upload is expected in this phase.

## Troubleshooting

| Symptom                                 | Check                                                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Sign-in disabled                        | Verify the three exact variable names, the publishable key prefix and the origin format. Restart or redeploy. |
| Start request returns 403               | Match the browser origin to SUBTOTAL_ORIGIN, including scheme, hostname and port.                             |
| Google redirect_uri_mismatch            | Compare Google's redirect URI with the Supabase Google panel character by character.                          |
| Google blocks the account               | Check audience, selected project and test-user membership.                                                    |
| Email never arrives                     | Check team membership, Auth logs, spam, cooldown and SMTP settings. Avoid repeated sends.                     |
| Link returns home or fails verification | Check the callback allowlist and email template. Start once and use the newest link in the same profile.      |
| Account retry notice                    | Check migration history and RPC permissions. Keep guest data intact and retry.                                |

## Official references

[Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) · [Migrations](https://supabase.com/docs/guides/deployment/database-migrations) · [API keys](https://supabase.com/docs/guides/getting-started/api-keys) · [Redirects](https://supabase.com/docs/guides/auth/redirect-urls) · [Google](https://supabase.com/docs/guides/auth/social-login/auth-google) · [Email](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [SMTP limits](https://supabase.com/docs/guides/auth/auth-smtp) · [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [Vercel variables](https://vercel.com/docs/environment-variables)
