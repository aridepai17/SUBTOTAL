# Account exit

## Staging setup

1. Use an isolated Supabase project with disposable users. Verify the Phase 20 callback and email or Google sign-in first.
2. Apply migrations in order through `20261230000100_internal_identity.sql` using the [identity migration procedure](phase-28-identity.md#apply-safely-on-staging). Check that the target project is staging before running any migration.
3. Set `SUPABASE_SECRET_KEY` in the server runtime only. Use the secret key from that project. Keep the existing publishable key for session requests. Never commit a secret or give it a public prefix.
4. Deploy the app and sign in again. The verified callback issues a ten-minute HttpOnly proof bound to the specific access token. A new token requires a fresh sign-in. With no secret configured, deletion fails closed.
5. Run the checks below before enabling deletion in production. Deleting a Supabase Auth user also affects **every other service and table using that identity**. Only deploy to a dedicated Subtotal project with reviewed foreign keys.

## Disposable account checks

- Create a guest plan, then sign in as A and import it. Sign in as B in a separate browser profile and add an unrelated subscription.
- Open A in two tabs. Export account JSON. Clear the list and verify the count, account and preferences. Check B and the separate guest copy. Decline the import prompt if shown.
- Queue an edit offline. Attempt sign-out, export the pending edits and review the discard prompt. Add another edit in a second tab and verify the earlier confirmation fails. Reconnect to sync or explicitly discard after reviewing the latest edits.
- Sign out and use Back. Check both tabs for the absence of A's data. Sign back in and confirm the server list is still empty.
- After ten minutes, verify deletion is refused. Sign out and back in. Type DELETE only for disposable A and confirm once. Check the home redirect and verify A is absent in Auth and the workspace tables. Recheck B, the browser copy and the downloaded file.

## Interrupted cleanup

The database lock persists across sessions. Since Phase 28 it is keyed by the internal owner UUID, while provider deletion uses the verified Supabase subject. An administrator can inspect `deletion_pending` on the workspace. The owner can return to Settings, choose Resume deletion and confirm again. Restore the server key or resolve any provider constraints before retrying. If the final response was lost, verify the Auth user and workspace before reporting success. No background job retries deletion.

Keep the migration in place during rollback. A previous app build cannot complete locked accounts. Restore this version to finish pending requests. A successfully deleted identity cannot be restored through the app.
