# Phase 28 - Internal account identity

## Goal

Keep PostgreSQL and Subtotal's account ownership independent of the login provider before introducing Clerk. Supabase Auth remains the only active provider in this phase. No Clerk keys, SDK, webhook, email delivery or hosted configuration are required.

## Model

| Identity         | Current source                | Purpose                                                      |
| ---------------- | ----------------------------- | ------------------------------------------------------------ |
| Provider subject | Supabase Auth user UUID       | Verify sign-in, sign-out and provider deletion               |
| Internal owner   | `subtotal_accounts.id` UUID   | Own workspace, plans, billing history and operation receipts |
| Workspace        | `subtotal_workspaces.id` UUID | Identify one workspace and its revision stream               |

`subtotal_accounts.supabase_user_id` is unique and currently mandatory. It references `auth.users` with cascading deletion. `subtotal_workspaces.owner_id` now references the internal account. Existing accounts retain their exact previous UUID; new signups receive a randomly generated independent owner UUID via a database trigger. This keeps browser import decisions, sync locks, offline queues and saved receipts intact during migration. The identity registry contains no email, password or session token.

The registry is not readable or writable by authenticated or anonymous clients. The no-argument `subtotal_owner()` security-definer function resolves only the current Supabase-authenticated request. All six workspace table policies and the snapshot, open and apply RPCs use that resolver. The batch and deletion-lock RPCs retain their existing signatures, revision locks and receipt behavior.

The server verifies the provider session before asking the database for its owner UUID. A missing mapping, malformed response or unavailable RPC is a temporary account failure, not permission to use a provider ID or silently switch to guest. The session response and workspace API keep their existing UUID shape; the browser never needs the provider subject for ownership.

Deletion still requires a recently verified provider session and the current internal workspace revision. The server locks the internal workspace, then deletes the verified Supabase Auth user (not the internal UUID). The foreign keys remove the account, workspace, subscriptions and receipts. A failed provider deletion remains pending under the existing lock.

## Apply safely on staging

This migration must run as one transaction using the normal migration runner. Installing the registration trigger locks `auth.users` against concurrent writes while existing accounts are backfilled, and changing the workspace FK/policies takes table locks. Schedule a maintenance window rather than applying individual SQL statements in the dashboard.

1. Confirm that the Supabase project is dedicated to Subtotal and that the project reference, applied migration history and current build are correct. Follow the backup and restore rehearsal in the [release procedure](../README.md#2-back-up-and-migrate).
2. Reconcile or export existing pending browser edits. Keep the old account and guest exports separate. Record the current workspace and plan counts and an existing disposable account's internal UUID, revision and receipt count.
3. Restrict account access to the maintenance operator; stop older account-writing deployments. In the isolated CLI directory from [sign-in setup](phase-20-setup.md#3-apply-the-account-migrations-to-the-fresh-staging-database), copy all current migrations, run `supabase migration list` and `supabase db push --dry-run`. A previously migrated Phase 27 project should list only `20261230000100_internal_identity.sql` as pending. Stop on drift or unexpected migrations.
4. After confirming the backup and target, run `supabase db push`, then `supabase migration list`. Deploy the matching Phase 28 app. Do not enable third-party JWT providers yet.
5. Check the following with disposable accounts, then reopen staging access. Production is a separate approval decision.

Read-only operator checks in the target SQL editor (only counts, no credentials or private subscription details):

```sql
select count(*) as missing_accounts
from auth.users u
left join public.subtotal_accounts a on a.supabase_user_id = u.id
where a.id is null;

select count(*) as orphaned_workspaces
from public.subtotal_workspaces w
left join public.subtotal_accounts a on a.id = w.owner_id
where a.id is null;
```

Both counts must be zero. Do not use these queries as a replacement for per-account authorization checks.

- [ ] A pre-existing account still has its original workspace ID, owner ID, revision, plan history and preferences. A queued write under its original owner can be reconciled.
- [ ] A newly registered account has an internal UUID different from its Supabase subject. A second sign-in resolves the same internal UUID.
- [ ] A cannot read or mutate B's workspace. Submitting the Supabase subject in place of the internal UUID is rejected.
- [ ] Disable connectivity during an edit, reconnect, and confirm the same draft and owner survive. Guest access and sample data remain separate.
- [ ] With disposable B, test sign-out and account deletion, including a failed deletion followed by a retry. Confirm the provider account and internal registry row are gone and A is unchanged.
- [ ] Verify hosted Google and email sign-in, provider deletion, and CI on the exact candidate before rollout.

### Rollback

Do not roll back to a Phase 27 app on the new schema. Phase 27 compares user subjects to owner IDs and cannot operate on new accounts whose UUIDs differ. Keep the migration in place, restrict writes, and deploy a fixed Phase 28-compatible build. Restoring a database backup discards changes since the backup unless separately reconciled; use only an approved recovery plan. The migration does not rewrite child rows or require users to reimport existing subscriptions.

## Phase 29 - Proposed Clerk transition

Reference the current [Supabase Clerk third-party integration](https://supabase.com/docs/guides/auth/third-party/clerk) and [Clerk Supabase guide](https://clerk.com/docs/guides/development/integrations/databases/supabase). They describe authenticating the Data API with Clerk session tokens. Do not enable it on the Phase 28 schema: `auth.uid()` expects a UUID, while Clerk subjects are text.

Recommended next steps, subject to a separate reviewed migration:

1. Add a protected identity-binding table keyed by trusted issuer and exact text subject, with a foreign key to the internal owner. Backfill the existing Supabase bindings. Add uniqueness constraints preventing one external identity from binding multiple owners. Store no token or password. Provision new Clerk users server-side with an idempotent transaction.
2. Replace the implementation of `subtotal_owner()` to read the verified issuer and subject from the authenticated JWT, not a client request or user-editable metadata. Accept only explicitly configured issuers for this environment. Verify signatures, expiry, audience and role at the provider/Data API boundary, reject unknown or revoked identities, and test Clerk text subjects without UUID casts. RLS, the command RPC and all owner keys remain internal UUIDs.
3. For existing users, require verified possession of the old and new identities in a single short-lived, server-bound linking flow, or an independently reviewed migration mapping with strong proof. Do not merge accounts on email address alone, even if the address is verified. Reject duplicate bindings and preserve workspace and queue UUIDs. Decide on a staging-only reset only if the product owner explicitly approves and no user data needs preservation.
4. Adapt sign-in, session verification, reauthentication, sign-out and account deletion to Clerk. Keep Supabase for data using its native third-party JWT integration and the publishable key. Do not run ordinary workspace operations with a service role or trust identity claims supplied in a request body.
5. Before retiring Supabase Auth, remove the current provider-specific cascade and mandatory Supabase binding in the same reviewed migration. Replace it with explicit, idempotent internal deletion and revocation logic. Disable all linked identities at deletion start, preserve the revision lock, and reconcile provider deletion/webhook retries without deleting a different account. Do not delete legacy provider users before this change: doing so today cascades their workspace.
6. Prove that the same account and pending queue survive linking, that unknown or wrong-issuer tokens cannot read or write another user's rows, and that simultaneous links/deletes cannot cause account takeover or orphaned data. Verify Clerk's real session and deletion behavior in isolated staging before cutting over. Maintain the last compatible deployment and a rollback plan until both identity flows are validated.

This phase deliberately leaves the provider switch, linking UI, token integration and new deletion workflow unimplemented. Reminder scheduling can later reference the same stable internal owner without depending on Clerk or Supabase user IDs.
