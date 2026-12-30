begin;
set local request.jwt.claim.sub = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
do $$
declare
    actor uuid := public.subtotal_owner();
    j public.subtotal_reminders;
    ctx jsonb;
    tag uuid;
    token uuid;
    provider uuid := gen_random_uuid();
    pref jsonb;
begin
    if has_function_privilege('authenticated','public.subtotal_mail_context(uuid,uuid)','execute')
        or has_function_privilege('anon','public.subtotal_mail_stop(uuid)','execute')
        or has_table_privilege('authenticated','public.subtotal_mail_events','select')
        then raise exception 'Mail grants'; end if;
    pref:=public.subtotal_reminder_preferences(true,2,null);
    insert into public.subtotal_reminders(owner_id,plan_id,renewal,trial,due_at,expires_at,available_at)
        select actor,id,current_date+2,false,now(),now()+interval '1 hour',now()
        from public.subtotal_plans where owner_id=actor;
    select * into strict j from public.subtotal_reminder_claim(1);
    if public.subtotal_mail_context(j.id,gen_random_uuid()) is not null
        then raise exception 'Wrong lease'; end if;
    ctx:=public.subtotal_mail_context(j.id,j.lease);
    token:=(ctx->>'token')::uuid;
    tag:=(ctx->>'tag')::uuid;
    if ctx->>'subject' is distinct from 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
        or token is null or tag is null or pref::text like '%'||token||'%'
        then raise exception 'Context'; end if;
    insert into public.subtotal_clerk_config(issuer) values('https://test.example');
    if public.subtotal_mail_context(j.id,j.lease)->>'subject' is not null
        then raise exception 'Legacy fallback after cutover'; end if;
    insert into public.subtotal_clerk_bindings values('https://test.example','user_Test',actor);
    if public.subtotal_mail_context(j.id,j.lease)->>'subject' is distinct from 'user_Test'
        then raise exception 'Clerk binding'; end if;
    delete from public.subtotal_clerk_bindings;
    delete from public.subtotal_clerk_config;
    if not public.subtotal_mail_begin(j.id,j.lease) then raise exception 'First send'; end if;
    update public.subtotal_mail set first_send=now()-interval '25 hours';
    if public.subtotal_mail_begin(j.id,j.lease) then raise exception 'Late retry'; end if;
    update public.subtotal_mail set first_send=now();
    perform public.subtotal_mail_record(tag,provider,'a','delivered',now());
    perform public.subtotal_mail_record(tag,provider,'a','delivered',now());
    perform public.subtotal_mail_record(tag,provider,'b','sent',now()-interval '5 seconds');
    if public.subtotal_mail_record(tag,gen_random_uuid()) or public.subtotal_mail_begin(j.id,j.lease)
        or (select count(*) from public.subtotal_mail_events)<>2
        or public.subtotal_mail_context(j.id,j.lease)->>'received' is distinct from 'true'
        then raise exception 'Duplicate or unordered event'; end if;
    perform public.subtotal_mail_record(tag,provider,'c','complained',now());
    if public.subtotal_reminder_ready(j.id,j.lease) or (public.subtotal_reminder_preferences()->>'enabled')::boolean
        then raise exception 'Complaint did not suppress'; end if;
    perform public.subtotal_reminder_preferences(true,2,(public.subtotal_reminder_preferences()->>'version')::uuid);
    perform public.subtotal_mail_stop(token);
    perform public.subtotal_mail_record(tag,provider,'d','bounced',now());
    if not (public.subtotal_reminder_preferences()->>'enabled')::boolean then raise exception 'Stale opt-out'; end if;
    perform public.subtotal_mail_stop((select unsubscribe_key from public.subtotal_reminder_settings where owner_id=actor));
    if (public.subtotal_reminder_preferences()->>'enabled')::boolean then raise exception 'Opt-out'; end if;
    delete from public.subtotal_workspaces where owner_id=actor;
    if exists(select from public.subtotal_mail_events) or exists(select from public.subtotal_mail)
        then raise exception 'Orphaned delivery'; end if;
end
$$;
rollback;
