-- Fail with an exception even when plpgsql.check_asserts is disabled.
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$
declare
    a uuid := public.subtotal_open('USD','UTC');
    cmd jsonb := jsonb_build_object('workspaceId',a,'schemaVersion',1,
        'operationId',gen_random_uuid(),'expectedRevision',0,'type','putPlan','currency','USD',
        'plan',jsonb_build_object('id',gen_random_uuid(),'originId',gen_random_uuid(),
            'workspaceId',a,'revision',0,'name','Test','category','Other','tile','#112233',
            'serviceKey','test','createdAt','2025-01-01T00:00:00Z',
            'prices','[{"effectiveFrom":"2025-01-01","amountMinor":799}]'::jsonb,
            'schedules','[{"startsOn":"2025-01-01","anchor":"2025-01-01","cycle":"monthly"}]'::jsonb,
            'lifecycle','[{"kind":"paused","startsOn":"2025-02-01","endsBefore":"2025-03-01"}]'::jsonb));
    saved jsonb;
    edit jsonb;
    bad jsonb;
begin
    if public.subtotal_open('EUR','UTC') <> a or public.subtotal_snapshot()->'plans' <> '[]'::jsonb
        then raise exception 'Initialization failed'; end if;
    if public.subtotal_apply(cmd) <> 1 then raise exception 'Insert failed'; end if;
    saved := public.subtotal_snapshot();
    if saved->>'trackingStart' is distinct from '2025-01-01'
       or saved#>>'{plans,0,prices,0,amountMinor}' is distinct from '799'
       or saved#>>'{plans,0,lifecycle,0,kind}' is distinct from 'paused'
       or saved#>>'{plans,0,schedules,0,cycle}' is distinct from 'monthly'
    then raise exception 'Invalid snapshot'; end if;

    edit := cmd || jsonb_build_object('operationId',gen_random_uuid(),'expectedRevision',1,
        'plan',saved#>'{plans,0}' || jsonb_build_object('name','Changed'));
    foreach bad in array array[
        cmd || '{"currency":"EUR"}'::jsonb,
        edit || '{"type":"setCurrency","currency":"EUR"}'::jsonb,
        edit || '{"ownerId":"spoofed"}'::jsonb,
        jsonb_set(edit,'{plan,prices,0,amountMinor}','0'),
        jsonb_set(edit,'{plan,prices}','[]'),
        jsonb_set(edit,'{plan,schedules,0,anchor}','"tomorrow"'),
        jsonb_set(edit,'{plan,prices,0,effectiveFrom}','"2026-01-01"'),
        jsonb_set(edit,'{plan,schedules,1}',edit#>'{plan,schedules,0}'),
        jsonb_set(edit,'{plan,lifecycle,0,kind}','"cancelled"')
    ] loop
        begin
            perform public.subtotal_apply(bad);
            raise exception 'Invalid command accepted' using errcode = 'XX000';
        exception when invalid_parameter_value then null;
        end;
        if public.subtotal_snapshot() is distinct from saved
           or (select count(*) from public.subtotal_operations) <> 1
        then raise exception 'Partial write survived'; end if;
    end loop;
    if public.subtotal_apply(edit) <> 2 then raise exception 'Edit failed'; end if;
    if public.subtotal_apply(cmd) <> 1 or public.subtotal_snapshot()->>'revision' <> '2'
        then raise exception 'Replay advanced revision'; end if;
    begin
        perform public.subtotal_apply(edit || jsonb_build_object('operationId',gen_random_uuid()));
        raise exception 'Stale command accepted' using errcode = 'XX000';
    exception when sqlstate 'P0001' then null;
    end;
    perform set_config('test.command',cmd::text,false);
    perform set_config('test.saved',public.subtotal_snapshot()::text,false);
end
$$;

set request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
do $$
declare
    cmd jsonb := current_setting('test.command')::jsonb;
    b uuid;
    t text;
    n int;
    attempt jsonb;
begin
    if public.subtotal_snapshot() is not null then raise exception 'Snapshot leaked'; end if;
    foreach t in array array['subtotal_workspaces','subtotal_plans','subtotal_prices',
        'subtotal_schedules','subtotal_lifecycle','subtotal_operations']
    loop
        execute format('select count(*) from public.%I',t) into n;
        if n <> 0 then raise exception 'Read leaked from %',t; end if;
        if has_table_privilege(current_user,'public.' || t,'INSERT,UPDATE,DELETE,TRUNCATE')
        then raise exception 'Direct write privilege on %',t; end if;
        begin
            execute format('delete from public.%I',t);
            raise exception 'Direct delete permitted on %',t;
        exception when insufficient_privilege then null;
        end;
    end loop;
    b := public.subtotal_open('INR','Asia/Kolkata');
    foreach attempt in array array[cmd,cmd || jsonb_build_object('expectedRevision',2,
        'operationId',gen_random_uuid(),'type','deletePlan','planId',cmd#>>'{plan,id}')]
    loop
        begin
            perform public.subtotal_apply(attempt);
            raise exception 'Foreign command accepted';
        exception when insufficient_privilege then null;
        end;
    end loop;
    -- Even identical plan, origin and operation IDs must be independent.
    cmd := jsonb_set(cmd || jsonb_build_object('workspaceId',b,'currency','INR'),
        '{plan,workspaceId}',to_jsonb(b));
    if public.subtotal_apply(cmd) <> 1 then raise exception 'Owner B insert failed'; end if;
    if (select count(*) from public.subtotal_operations) <> 1
        or public.subtotal_snapshot()->>'currency' <> 'INR'
    then raise exception 'Account B data mixed'; end if;
end
$$;

-- Test RLS itself even if a future grant accidentally permits direct writes.
reset role;
begin;
grant insert, update, delete on all tables in schema public to authenticated;
set local role authenticated;
do $$
declare
    t text;
    affected int;
    a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
begin
    foreach t in array array['subtotal_workspaces','subtotal_plans','subtotal_prices',
        'subtotal_schedules','subtotal_lifecycle','subtotal_operations']
    loop
        execute format('update public.%I set owner_id = owner_id where owner_id = $1',t) using a;
        get diagnostics affected = row_count;
        if affected <> 0 then raise exception 'Foreign update on %',t; end if;
        execute format('delete from public.%I where owner_id = $1',t) using a;
        get diagnostics affected = row_count;
        if affected <> 0 then raise exception 'Foreign delete on %',t; end if;
        begin
            execute format('update public.%I set owner_id = $1',t) using a;
            raise exception 'Owner reassignment permitted on %',t;
        exception when insufficient_privilege then null;
        end;
    end loop;
    begin
        insert into public.subtotal_workspaces(owner_id,currency,time_zone,tracking_start)
            values (a,'USD','UTC',current_date);
        raise exception 'Spoofed insert permitted';
    exception when insufficient_privilege then null;
    end;
end
$$;
rollback;
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$
declare
    cmd jsonb := current_setting('test.command')::jsonb;
begin
    if public.subtotal_snapshot() is distinct from current_setting('test.saved')::jsonb
        then raise exception 'Account A changed'; end if;
    perform public.subtotal_apply(cmd || jsonb_build_object('type','deletePlan',
        'operationId',gen_random_uuid(),'expectedRevision',2,'planId',cmd#>>'{plan,id}'));
    if exists (select from public.subtotal_prices) or exists (select from public.subtotal_schedules)
        or exists (select from public.subtotal_lifecycle) or exists (select from public.subtotal_plans)
        or (select count(*) from public.subtotal_operations) <> 3
    then raise exception 'Incorrect cascade'; end if;
    begin
        perform public.subtotal_apply(cmd || jsonb_build_object('operationId',gen_random_uuid(),
            'expectedRevision',3));
        raise exception 'Deleted plan reappeared';
    exception when invalid_parameter_value then null;
    end;
end
$$;
set request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
do $$
begin
    if (select count(*) from public.subtotal_prices) <> 1 then raise exception 'Cascade crossed owners'; end if;
end
$$;
set request.jwt.claim.sub = '';
do $$
begin
    begin
        perform public.subtotal_open('USD','UTC');
        raise exception 'Missing identity accepted';
    exception when insufficient_privilege then null;
    end;
end
$$;
set role anon;
do $$
declare
    stmt text;
begin
    foreach stmt in array array['select public.subtotal_snapshot()', 'select public.subtotal_apply(null)',
        'select public.subtotal_open(''USD'',''UTC'')','select * from public.subtotal_plans',
        'select * from public.subtotal_operations']
    loop
        begin
            execute stmt;
            raise exception 'Anonymous access allowed';
        exception when insufficient_privilege then null;
        end;
    end loop;
end
$$;
reset role;
