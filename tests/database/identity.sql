-- Test backfill with populated history, then create a new independent identity.
begin;
-- The Auth writer does not have access to the public identity registry.
create role test_auth_writer nologin;
grant usage on schema auth to test_auth_writer;
grant insert on auth.users to test_auth_writer;
do $$
declare
    legacy uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    provider uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    unknown uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    owner uuid;
    saved jsonb;
    cmd jsonb;
    w uuid;
    t text;
    n bigint;
begin
    select snapshot, command into strict saved, cmd from public.test_legacy_identity;
    perform set_config('request.jwt.claim.sub',legacy::text,true);
    if public.subtotal_owner() is distinct from legacy
       or public.subtotal_snapshot() is distinct from saved
       or public.subtotal_apply(cmd) <> 1
       or public.subtotal_snapshot() is distinct from saved
    then raise exception 'Backfill changed identity, history or receipt'; end if;

    set local role test_auth_writer;
    insert into auth.users values (provider);
    reset role;
    perform set_config('request.jwt.claim.sub',provider::text,true);
    owner := public.subtotal_owner();
    if owner is null or owner = provider or owner = legacy
    then raise exception 'New identity not independent'; end if;
    if has_table_privilege('authenticated','public.subtotal_accounts','SELECT,INSERT,UPDATE,DELETE')
       or has_table_privilege('anon','public.subtotal_accounts','SELECT,INSERT,UPDATE,DELETE')
       or has_function_privilege('anon','public.subtotal_owner()','EXECUTE')
       or has_function_privilege('authenticated','public.subtotal_register_account()','EXECUTE')
    then raise exception 'Identity registry exposed'; end if;

    set local role authenticated;
    if public.subtotal_owner() is distinct from owner
       or public.subtotal_snapshot() is not null
    then raise exception 'Foreign snapshot exposed'; end if;
    w := public.subtotal_open('USD','UTC');
    if public.subtotal_snapshot()#>>'{context,ownerId}' is distinct from owner::text
       or public.subtotal_open('EUR','UTC') <> w
    then raise exception 'Workspace not bound to internal identity'; end if;
    foreach t in array array['subtotal_workspaces','subtotal_plans','subtotal_prices','subtotal_schedules',
        'subtotal_lifecycle','subtotal_operations']
    loop
        execute format('select count(*) from public.%I where owner_id = $1',t) into n using legacy;
        if n <> 0
        then raise exception 'Other owner exposed'; end if;
    end loop;
    begin
        perform public.subtotal_apply(cmd);
        raise exception 'Cross-owner write accepted';
    exception when insufficient_privilege then null;
    end;
    cmd := jsonb_set(cmd || jsonb_build_object('workspaceId',w),'{plan,workspaceId}',to_jsonb(w));
    if public.subtotal_batch(jsonb_build_array(cmd)) <> 1
    then raise exception 'Mapped write failed'; end if;
    if public.subtotal_snapshot()#>>'{plans,0,name}' <> 'Legacy plan'
       or (select count(*) from public.subtotal_operations) <> 1
    then raise exception 'Mapped write or receipt failed'; end if;
    begin
        perform public.subtotal_begin_exit(owner,1);
        raise exception 'User can initiate privileged deletion';
    exception when insufficient_privilege then null;
    end;
    reset role;
    if not public.subtotal_begin_exit(owner,1) then raise exception 'Exit lock failed'; end if;
    delete from auth.users where id=provider;
    if exists (select from public.subtotal_accounts where id=owner)
       or exists (select from public.subtotal_workspaces where owner_id=owner)
       or exists (select from public.subtotal_operations where owner_id=owner)
       or exists (select from public.subtotal_plans where owner_id=owner)
       or exists (select from public.subtotal_prices where owner_id=owner)
       or exists (select from public.subtotal_schedules where owner_id=owner)
       or exists (select from public.subtotal_lifecycle where owner_id=owner)
    then raise exception 'Deletion left owned data'; end if;
    perform set_config('request.jwt.claim.sub',legacy::text,true);
    if public.subtotal_snapshot() is distinct from saved
    then raise exception 'Deletion crossed accounts'; end if;

    -- Deleted and unknown identities must fail closed even with an authenticated role.
    set local role authenticated;
    foreach provider in array array[provider,unknown,owner]
    loop
        perform set_config('request.jwt.claim.sub',provider::text,true);
        if public.subtotal_owner() is not null or public.subtotal_snapshot() is not null
        then raise exception 'Unmapped identity resolved'; end if;
        begin
            perform public.subtotal_open('USD','UTC');
            raise exception 'Unmapped identity opened workspace';
        exception when insufficient_privilege then null;
        end;
    end loop;
    reset role;
end
$$;
rollback;
-- Remove only the disposable seed after checking its actual cascade.
delete from auth.users where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
drop table public.test_legacy_identity;
