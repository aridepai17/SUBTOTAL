begin;
set local request.jwt.claim.sub = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
do $$
declare
    actor uuid := public.subtotal_owner();
    pref jsonb;
    j public.subtotal_reminders;
    other public.subtotal_reminders;
    n int;
begin
    if has_function_privilege('authenticated','public.subtotal_reminder_claim(integer)','execute')
        or has_function_privilege('anon','public.subtotal_reminder_preferences(boolean,integer,uuid)','execute')
        or has_table_privilege('authenticated','public.subtotal_reminders','select')
        then raise exception 'Unexpected reminder grants'; end if;
    if not public.subtotal_bills('2024-02-29','yearly','2025-02-28')
        or not public.subtotal_bills('2024-01-31','quarterly','2024-04-30')
        or not public.subtotal_bills('2024-01-31','monthly','2024-03-31')
        or public.subtotal_bills('2024-01-31','monthly','2024-03-29')
        or public.subtotal_bills('2024-01-31','weekly','2024-02-06')
        or not public.subtotal_bills('2024-01-31','weekly','2024-02-07')
        then raise exception 'Anchor drift'; end if;
    if public.subtotal_reminder_preferences() <> '{"enabled":false,"lead":2,"version":null}'::jsonb
        then raise exception 'Consent default'; end if;
    pref := public.subtotal_reminder_preferences(true,2,null);
    begin
        perform public.subtotal_reminder_preferences(false,2,null);
        raise exception 'Stale write accepted' using errcode='XX000';
    exception when sqlstate 'P0001' then null; end;
    update public.subtotal_workspaces set time_zone='America/New_York' where owner_id=actor;
    update public.subtotal_schedules set anchor='2032-03-16',trial_start='2032-03-01',starts_on='2032-03-01'
        where owner_id=actor;
    perform public.subtotal_reminder_tick('2032-03-14 12:00Z');
    perform public.subtotal_reminder_tick('2032-03-14 12:00Z');
    select * into strict j from public.subtotal_reminders;
    if not j.trial or j.due_at<>'2032-03-14 13:00Z' or j.renewal<>'2032-03-16'
        then raise exception 'DST or trial date'; end if;
    insert into public.subtotal_lifecycle(owner_id,workspace_id,plan_id,starts_on,kind)
        select owner_id,workspace_id,id,'2032-03-16','paused' from public.subtotal_plans where owner_id=actor;
    update public.subtotal_workspaces set revision=revision+1 where owner_id=actor;
    perform public.subtotal_reminder_tick('2032-03-14 12:00Z');
    if exists(select from public.subtotal_reminders where state<>'cancelled') then raise exception 'Paused'; end if;
    delete from public.subtotal_lifecycle where owner_id=actor;
    update public.subtotal_workspaces set revision=revision+1 where owner_id=actor;
    perform public.subtotal_reminder_tick('2032-03-14 12:00Z');
    -- Move only the queue clock to exercise real leases without sleeps.
    update public.subtotal_reminders set available_at=now(),expires_at=now()+interval '1 hour',due_at=now();
    select * into strict j from public.subtotal_reminder_claim();
    if exists(select from public.subtotal_reminder_claim()) then raise exception 'Duplicate lease'; end if;
    if public.subtotal_reminder_ready(j.id,j.lease) is distinct from true
        then raise exception 'Expected valid lease before deadline tests'; end if;

    -- Job expiry must reject the current token even while its lease is live.
    update public.subtotal_reminders set expires_at=now()-interval '1 second' where id=j.id;
    if public.subtotal_reminder_ready(j.id,j.lease) is distinct from false
        then raise exception 'Expired job reported ready'; end if;
    if public.subtotal_reminder_finish(j.id,j.lease,'accepted') is distinct from false
        then raise exception 'Expired job accepted completion'; end if;

    -- Restore the job deadline and expire only the current lease. No other
    -- worker has claimed the job, so the lease token still matches.
    update public.subtotal_reminders set expires_at=j.expires_at,
        available_at=now()-interval '1 second' where id=j.id;
    if public.subtotal_reminder_ready(j.id,j.lease) is distinct from false
        then raise exception 'Expired current lease reported ready'; end if;
    if public.subtotal_reminder_finish(j.id,j.lease,'accepted') is distinct from false
        then raise exception 'Expired current lease accepted completion'; end if;
    if not exists(select from public.subtotal_reminders where id=j.id
        and state='leased' and lease=j.lease and accepted_at is null and attempts=j.attempts)
        or not exists(select from public.subtotal_reminder_attempts where job=j.id
            and attempt=j.attempts and outcome is null and finished_at is null)
        then raise exception 'Rejected completion modified the job or attempt'; end if;

    -- Reclaim only after both deadline checks have run.
    select * into strict other from public.subtotal_reminder_claim();
    if public.subtotal_reminder_finish(j.id,j.lease,'accepted') or
        not public.subtotal_reminder_finish(other.id,other.lease,'retry')
        then raise exception 'Stale lease or retry'; end if;
    if exists(select from public.subtotal_reminder_claim()) then raise exception 'No backoff'; end if;
    for n in 3..5 loop
        update public.subtotal_reminders set available_at=now();
        select * into strict j from public.subtotal_reminder_claim();
        perform public.subtotal_reminder_finish(j.id,j.lease,'retry');
    end loop;
    if (select state from public.subtotal_reminders)<>'failed' or
        (select count(*) from public.subtotal_reminder_attempts where finished_at is not null)<>5
        then raise exception 'Retry cap'; end if;
    insert into public.subtotal_reminders(owner_id,plan_id,renewal,trial,due_at,available_at,expires_at)
        select actor,j.plan_id,j.renewal+i,false,now(),now(),now()+interval '1 hour' from generate_series(1,2) i;
    select * into strict j from public.subtotal_reminder_claim(1);
    if not public.subtotal_reminder_finish(j.id,j.lease,'accepted') then raise exception 'Receipt'; end if;
    select * into strict other from public.subtotal_reminder_claim();
    if not public.subtotal_reminder_ready(other.id,other.lease) then raise exception 'Valid lease'; end if;
    perform public.subtotal_reminder_preferences(false,2,(pref->>'version')::uuid);
    if public.subtotal_reminder_ready(other.id,other.lease) then raise exception 'Revoked lease'; end if;
    if public.subtotal_reminder_finish(other.id,other.lease,'accepted') or
        (select count(*) from public.subtotal_reminders where state='accepted')<>1
        then raise exception 'Consent revocation'; end if;
    perform set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
    perform public.subtotal_open('USD','UTC');
    if public.subtotal_reminder_preferences()->>'version' is not null then raise exception 'Owner leak'; end if;
    delete from public.subtotal_workspaces where owner_id=actor;
    if exists(select from public.subtotal_reminders) or exists(select from public.subtotal_reminder_attempts)
        then raise exception 'Orphaned rows'; end if;
end
$$;
rollback;
