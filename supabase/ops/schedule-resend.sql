-- Run once as admin after configuring Vault and verifying the staging worker.
-- The URL is pinned at install time so later edits cannot redirect the bearer.
do $$
declare
    site text := (select decrypted_secret from vault.decrypted_secrets
        where name='subtotal_mail_origin');
begin
    if site is null or site !~ '^https://[a-zA-Z0-9.-]+$' then
        raise exception 'Set subtotal_mail_origin to an HTTPS origin without a trailing slash';
    end if;
    if not exists(select from vault.decrypted_secrets where name='subtotal_mail_cron'
        and length(decrypted_secret)>=32) then raise exception 'Missing subtotal_mail_cron'; end if;
    if exists(select from cron.job where jobname='subtotal-resend-v1') then
        raise exception 'Inspect the existing subtotal-resend-v1 job first';
    end if;
    perform cron.schedule('subtotal-resend-v1','* * * * *',format($task$
        select net.http_post(
            url := %L,
            headers := jsonb_build_object('Content-Type','application/json',
                'Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets
                    where name='subtotal_mail_cron')),
            body := '{}'::jsonb, timeout_milliseconds := 60000
        );
    $task$,site||'/api/cron/reminders'));
end
$$;
