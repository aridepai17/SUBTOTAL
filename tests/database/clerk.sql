begin;
do $$
declare
    issuer_a text := 'https://example.clerk.accounts.dev';
    legacy uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    before_link jsonb;
    other uuid;
    w uuid;
    cmd jsonb;
begin
    perform set_config('request.jwt.claim.sub',legacy::text,true);
    before_link := public.subtotal_snapshot();
    if before_link is null then raise exception 'Missing legacy fixture'; end if;
    insert into public.subtotal_clerk_config(issuer) values (issuer_a);
    if public.subtotal_owner() is not null then raise exception 'Legacy access survived cutover'; end if;
    if has_function_privilege('authenticated','public.subtotal_clerk_provision(text,text)','execute')
       or has_function_privilege('anon','public.subtotal_clerk_retire(text,text)','execute')
       or has_function_privilege('service_role','public.subtotal_clerk_bind(text,text,uuid)','execute')
       or has_table_privilege('authenticated','public.subtotal_clerk_bindings','SELECT,INSERT,UPDATE,DELETE')
    then raise exception 'Public identity mutation or disclosure'; end if;
    perform public.subtotal_clerk_bind(issuer_a,'user_Legacy',legacy);
    begin
        perform public.subtotal_clerk_bind(issuer_a,'user_Second',legacy);
        raise exception 'Two subjects linked to one owner';
    exception when unique_violation then null;
    end;
    begin
        perform public.subtotal_clerk_bind(issuer_a,'user_Legacy',gen_random_uuid());
        raise exception 'Reassigned existing subject';
    exception when insufficient_privilege then null;
    end;
    delete from auth.users where id=legacy;
    set local role service_role;
    other := public.subtotal_clerk_provision(issuer_a,'user_New');
    if other=legacy or other is null
       or public.subtotal_clerk_provision(issuer_a,'user_New') is distinct from other
    then raise exception 'Duplicate registration'; end if;
    reset role;
    set local role authenticated;
    perform set_config('request.jwt.claims',jsonb_build_object('iss',issuer_a,
        'role','authenticated','sub','user_Legacy')::text,true);
    if public.subtotal_snapshot() is distinct from before_link then raise exception 'History lost'; end if;
    perform set_config('request.jwt.claims','{"iss":"https://wrong.example","role":"authenticated","sub":"user_Legacy"}',true);
    if public.subtotal_owner() is not null or public.subtotal_snapshot() is not null
    then raise exception 'Wrong issuer accepted'; end if;
    perform set_config('request.jwt.claims',jsonb_build_object('iss',issuer_a,
        'role','authenticated','sub','user_New')::text,true);
    if public.subtotal_snapshot() is not null then raise exception 'Read crossed owners'; end if;
    w := public.subtotal_open('INR','Asia/Kolkata');
    cmd := jsonb_build_object('type','setPreferences','schemaVersion',1,
        'workspaceId',w,'operationId',gen_random_uuid(),'expectedRevision',0,
        'preferences',jsonb_build_object('weekStartsOn','sunday','dateFormat','iso','alertDays',7));
    perform public.subtotal_apply(cmd);
    if public.subtotal_snapshot()#>>'{context,ownerId}' is distinct from other::text
       or public.subtotal_apply(cmd) <> 1 then raise exception 'Invalid workspace or replay'; end if;
    begin
        perform public.subtotal_apply(cmd || jsonb_build_object('workspaceId',before_link->>'id'));
        raise exception 'Cross-owner write';
    exception when insufficient_privilege then null;
    end;
    reset role;
    perform public.subtotal_begin_exit(other,1);
    perform public.subtotal_clerk_retire(issuer_a,'user_New');
    perform public.subtotal_clerk_retire(issuer_a,'user_New');
    if public.subtotal_owner() is not null or exists(select from public.subtotal_workspaces where owner_id=other)
        or not exists(select from public.subtotal_workspaces where owner_id=legacy)
    then raise exception 'Incorrect deletion'; end if;
    begin
        perform public.subtotal_clerk_provision(issuer_a,'user_New');
        raise exception 'Recreated deleted account';
    exception when insufficient_privilege then null;
    end;
end
$$;
rollback;
