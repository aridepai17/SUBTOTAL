# Phase 32 - Resend reminders

The existing Phase 31 schedule creates jobs. A separate worker sends renewal and trial reminders to the current verified primary email. Each job sends one transactional message. The HTML and text versions show the service and scheduled date. No notes, prices, payment details or email addresses appear in the subject. A delivery event confirms acceptance by the receiving mail server. Inbox placement and reading are unknown.

## 1. Run locally without sending

Use Node 24 and pnpm 11.25.0. Leave REMINDER_SEND_ENABLED false in local development, previews and CI. No Resend credentials are required for automated tests. Stop any preview already using port 3100. PostgreSQL needs initdb, pg_ctl, psql and dblink.

```bash
cd ~/Projects/SUBTOTAL
pnpm install --frozen-lockfile
pnpm check
bash tests/database/run.sh
pnpm build
pnpm exec playwright install chromium
pnpm exec playwright test --workers=1 --forbid-only
```

For a focused rerun after the build:

```bash
pnpm exec vitest run tests/unit/resend.test.ts
pnpm exec playwright test tests/e2e/resend.spec.ts tests/e2e/auth.spec.ts --grep 'reminder link|public requests|email preferences' --workers=1
```

## 2. Prepare a private staging project

Use a staging database containing only test accounts and mailboxes you control. Enabling the worker processes **all** eligible opted-in accounts, including jobs created in Phase 31. Use a dedicated Resend configuration for this environment. The app needs a stable, publicly reachable HTTPS origin for webhooks and opt-out links. If hosting is pending, complete the offline checks now and keep delivery disabled. Do not point a staging sender at production.

Confirm the Phase 31 migration and scheduler are installed. Check backups and migration history. Replace the project reference below. This temporary CLI directory keeps your existing Supabase link untouched.

```bash
cd ~/Projects/SUBTOTAL
repo_root="$PWD"
stage_dir="$(mktemp -d)"
cd "$stage_dir"
supabase login
supabase init
mkdir -p supabase/migrations
cp "$repo_root"/supabase/migrations/*.sql supabase/migrations/
supabase link --project-ref YOUR_STAGING_PROJECT_REF
supabase migration list
supabase db push --dry-run
```

Proceed only when the intended project shows just 20261231000200_resend.sql pending. Resolve drift before proceeding. Never reset a shared database.

```bash
supabase db push
supabase migration list
cd "$repo_root"
```

## 3. Verify a sending domain

1. Open [Resend Domains](https://resend.com/domains) and add a dedicated sending subdomain you control, such as reminders.example.org. Substitute your real domain throughout.
2. At your DNS provider, copy each required host, type, value and priority from Resend. Check how the DNS host appends your domain. Avoid replacing the root domain's existing mailbox MX records. Use the exact DKIM and SPF records shown for this subdomain.
3. Start verification in Resend. Wait for sending to be verified. Review DMARC alignment with your existing domain policy. Leave click and open tracking off for these messages, especially for unsubscribe URLs.
4. In [API Keys](https://resend.com/api-keys) create a sending-only key scoped to that domain. Store it in the staging server's secret manager. The From value is a bare mailbox such as alerts@reminders.example.org. The app adds the Subtotal display name.

## 4. Deploy with sending disabled

Keep your existing Supabase and Clerk configuration. SUPABASE_URL and SUBTOTAL_ORIGIN must be HTTPS origins without trailing slashes. SUPABASE_SECRET_KEY is server-only. For Clerk, the build and runtime must use NEXT_PUBLIC_SUBTOTAL_AUTH=clerk, the configured CLERK_ISSUER and its matching CLERK_SECRET_KEY. A Clerk project never falls back to the legacy email if a binding is missing.

Generate a separate secret for the scheduled request and save it privately.

```bash
openssl rand -hex 32
```

Set these server variables on the staging host. Never commit the values or expose them with a NEXT_PUBLIC_ prefix.

```dotenv
REMINDER_SEND_ENABLED=false
REMINDER_CRON_SECRET=<generated value>
RESEND_API_KEY=<sending key>
RESEND_FROM=alerts@reminders.example.org
RESEND_WEBHOOK_SECRET=<endpoint signing secret from step 5>
```

Deploy with the webhook secret unset if the endpoint needs to exist first. The endpoint returns 503 until configured. Restart or redeploy after changing server variables. Ensure hosting protection allows Resend and the scheduler to reach their specific routes. Keep the worker's bearer check and the webhook signature check enabled.

## 5. Configure delivery events

In [Resend Webhooks](https://resend.com/webhooks), add https://stage.example.org/api/webhooks/resend using your staging origin. Subscribe to email.sent, email.delivered, email.delivery_delayed, email.failed, email.bounced, email.complained and email.suppressed. Copy this endpoint's signing secret beginning with whsec_ into RESEND_WEBHOOK_SECRET and redeploy.

The handler verifies the original bytes with the three Svix headers. It ignores unrelated messages and stores only the provider ID, event ID, kind, timestamp and internal job reference. The random subtotal_delivery tag links an early event to the job. Events are append-only and deduplicated by event ID. A bounce, complaint or suppression turns off reminders for the matching consent. A user who opts back in gets a fresh unsubscribe key. A stale link cannot disable that new consent.

## 6. Stage one real reminder

Use a test account with a verified address you control. Check that there are no other eligible recipients. Sign in, create a monthly subscription renewing two local dates from today, and opt in with a two-day notice. Save and reload Settings. The paused notice should be visible.

Run the following in the staging project's SQL Editor. Use a test workspace where the current local time is between 09:00 and midnight to make the job immediately due. Otherwise wait until 09:00 in that workspace. A second tick should leave one job for the occurrence.

```sql
select public.subtotal_reminder_tick();
select public.subtotal_reminder_tick();
select state, trial, renewal, due_at, expires_at, attempts
from public.subtotal_reminders order by due_at desc limit 20;
select count(*) as due_now from public.subtotal_reminders
where state in ('queued','retry','leased') and available_at<=now() and expires_at>now();
```

Before installing the recurring sender, run this in macOS zsh. The secret is entered through a hidden prompt. The request contains no recipient or plan data. Replace the origin.

```bash
stage_origin=https://stage.example.org
read -rs 'worker_secret?Staging worker secret: '
echo
subtotal_run_staging_worker() {
    printf 'Authorization: Bearer %s\n' "$worker_secret" |
        curl --fail-with-body --silent --show-error --request POST \
            --header @- "$stage_origin/api/cron/reminders"
    echo
}
subtotal_run_staging_worker
```

Verify the disabled response, then set REMINDER_SEND_ENABLED=true on staging and redeploy. Run these in the same shell.

```bash
subtotal_run_staging_worker
subtotal_run_staging_worker
unset worker_secret
unfunction subtotal_run_staging_worker
```

For one due job, expect accepted=1 on the first enabled call and zero further sends on the second. A 401 indicates a wrong bearer. A 503 indicates missing configuration or an unavailable dependency. Inspect the provider dashboard if the worker reports retry or failed. Do not share keys, tokens, raw webhook bodies or full unsubscribe URLs in logs or screenshots.

```sql
select j.id, j.state, j.attempts, m.provider_id, m.received_at,
       e.kind, e.occurred_at
from public.subtotal_reminders j
left join public.subtotal_mail m on m.job=j.id
left join public.subtotal_mail_events e on e.job=j.id
order by j.due_at desc, e.occurred_at desc limit 30;
```

Confirm the message, date and links in your test inbox. Replay an event from Resend and verify that its event count is unchanged. Open Unsubscribe, reload Settings and verify consent is unchanged. Confirm the form, reload Settings and verify reminders are disabled. Test a trial separately. Check that a message cannot be sent to another owner. Treat the opt-out link as a bearer capability. Redact query strings from access logs and keep tracking disabled.

## 7. Schedule the sender

Enable Supabase Cron and pg_net in staging. In Supabase Vault create subtotal_mail_origin with the staging HTTPS origin and subtotal_mail_cron with the same value as REMINDER_CRON_SECRET. Never paste the bearer into a cron command. Inspect supabase/ops/schedule-resend.sql and run it once in the SQL Editor as administrator. The origin is pinned when installed. Recreate the job deliberately when changing hosts. Vault supplies the bearer on every run.

```sql
select jobname,schedule,active from cron.job
where jobname in ('subtotal-reminders-v1','subtotal-resend-v1');
select r.status,r.start_time,r.end_time
from cron.job_run_details r join cron.job j using(jobid)
where j.jobname='subtotal-resend-v1' order by r.start_time desc limit 10;
select id,status_code,timed_out,error_msg,created
from net._http_response order by created desc limit 10;
```

A successful cron run means the HTTP request was queued. Check its HTTP status and the mail event history. Every minute the worker claims one job at a time, up to 20, stopping after the first retry or once its 15-second intake window closes. The host must allow the route's 60-second budget. Monitor due backlog, retries, failed jobs and webhook lag before expanding the cohort.

## Delivery limits and rollback

- A stable job UUID is the Resend idempotency key. After 23 hours from the first send attempt the database refuses another attempt. The provider window is 24 hours. A changed payload can produce a conflicting-key rejection. Never rotate the key to bypass it.
- Phase 31 retries up to five total attempts, with delays of 1, 2, 4 and 8 minutes, subject to local midnight expiry. Counts describe worker actions. The database can turn the fifth retry into a terminal failure. A signed event may establish provider receipt after a lost response. Provider failures after acceptance are recorded separately. Avoid blindly replaying those jobs.
- The final lease check cannot retract a request already in flight. Delivery records follow job cleanup after 45 days and cascade on account deletion. Resend has its own retention policy.
- To pause, set REMINDER_SEND_ENABLED=false and redeploy. Unschedule the sender below. Leave the webhook and unsubscribe routes active for prior mail. Keep the additive migration, receipts and consent data. Do not replay accepted jobs.

```sql
select cron.unschedule('subtotal-resend-v1');
```

## Provider references

[Sending](https://resend.com/docs/api-reference/emails/send-email) · [Domains](https://resend.com/docs/dashboard/domains/introduction) · [Idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys) · [Verification](https://resend.com/docs/webhooks/verify-webhooks-requests) · [Events](https://resend.com/docs/webhooks/event-types) · [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions)
