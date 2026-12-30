# Phase 31 - Email reminder infrastructure

Signed-in users can opt in under Settings > Email reminders. The switch starts off. The default lead is two days. Email preferences are online-only and independent of calendar exports and the offline queue. Guests and samples cannot opt in. No email leaves Subtotal in this phase.

## Staging rollout

Use a staging project with Phase 30 applied. Verify its backup and CLI migration history before writing. Never reset a shared database. Use an isolated CLI directory to avoid changing your existing project link.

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

Check that the intended project is linked and only 20261231000100_reminders.sql is pending. Stop on drift. Apply the migration before deploying the app.

```bash
supabase db push
supabase migration list
cd "$repo_root"
cat supabase/ops/schedule-reminders.sql
```

Enable Cron (pg_cron) under Integrations in staging. Paste the contents of the displayed SQL file into that project's SQL Editor and run once as the database admin. It refuses to replace an existing job. No new application secrets are needed. See [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart).

## Smoke test

1. Run `pnpm dev` with existing staging Clerk and Supabase settings. Sign in using a test account. Create a monthly plan renewing three local dates from today.
2. Enable email reminders with a two-day lead. Save, reload and verify the selection. Tomorrow at 9 AM in the workspace time zone is the expected reminder. Allow one cron cycle or manually run the tick as the database administrator.
3. Inspect the staging queue and scheduler with the following queries. Running the tick twice should leave a single job for that occurrence.

```sql
select public.subtotal_reminder_tick();
select state, trial, renewal, due_at, expires_at, attempts
from public.subtotal_reminders order by due_at desc limit 20;
select jobname, schedule, active from cron.job where jobname='subtotal-reminders-v1';
select r.status, r.start_time, r.end_time
from cron.job_run_details r join cron.job j using(jobid)
where j.jobname='subtotal-reminders-v1' order by r.start_time desc limit 10;
select count(*) as waiting_accounts, min(refresh_at) as oldest
from public.subtotal_reminder_settings where enabled and refresh_at<=now();
```

4. Pause the plan across the charge date. Confirm the pending job is cancelled. Resume before renewal and rerun the tick. Opt out and verify that the job is cancelled again. Confirm guests have no email controls.
5. Investigate repeated failed runs or a growing refresh backlog. Each minute handles 100 accounts, up to 1,000 expirations and 1,000 old records. For larger cohorts, measure the delay and increase scheduling capacity before rollout. The pending-deletion accounts included in the backlog query are skipped by the scheduler.

## Scheduling and worker contract

- PostgreSQL computes today and tomorrow in each workspace's saved zone. The original anchor determines renewal dates. Short months clamp to the final day. A trial's first charge is flagged. A paused or cancelled period covering the renewal suppresses it.
- Same-day catch-up is allowed until the next local midnight. A missed day is never replayed. Before Phase 32, due jobs expire without delivery. Records are eligible for cleanup 45 days after expiry. Account removal cascades immediately.
- Workspace writes invalidate outstanding jobs for that owner. The next tick rebuilds eligible rows while keeping job IDs, attempts and accepted receipts. Only server-confirmed changes affect scheduling. A change sitting in an offline queue has no effect yet.
- The future sender calls subtotal_reminder_claim(20) as service_role. Claims last five minutes. Use the stable job UUID as the provider idempotency key across attempts. Resolve the current verified recipient and plan server-side. Never take the recipient from a browser request. Call subtotal_reminder_ready(job_id, lease_token) immediately before sending. Skip work when false.
- Call subtotal_reminder_finish(job_id, lease_token, result) with accepted, retry or failed. False means the lease is no longer current. A provider acceptance is distinct from inbox delivery. Retry delays are 1, 2, 4 and 8 minutes, with a five-attempt cap. Expired leases are reclaimable. The attempts table records timeouts and outcomes without storing message bodies or email addresses.
- A database lease cannot make an external HTTP call atomic. Phase 32 must handle lost responses, duplicate suppression, provider webhooks, and unsubscribe before enabling sends. An in-flight request may finish after an opt-out.

## Verification and rollback

Run `pnpm check`, `bash tests/database/run.sh` with PostgreSQL and dblink available, and the browser commands from the PR. Database tests use a disposable cluster.

To stop scheduling, run `select cron.unschedule('subtotal-reminders-v1');` in the same project. Stop any future sender separately. Roll the app back to Phase 30.1 and retain the additive migration and consent records. Do not remove live tables or replay migrations. Production rollout requires independent approval.
