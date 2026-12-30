begin;
do $$
begin
    if has_function_privilege('authenticated','public.subtotal_take(text,integer)','execute')
       or has_function_privilege('authenticated','public.subtotal_apply_internal(jsonb)','execute')
       or has_function_privilege('anon','public.subtotal_take(text,integer)','execute')
       or has_table_privilege('authenticated','public.subtotal_limits','SELECT,UPDATE,INSERT,DELETE')
    then raise exception 'Limiter exposed'; end if;
end
$$;
insert into public.subtotal_limits values ('full',999999999,1),('expired',0,100);
set local role service_role;
do $$
begin
    if public.subtotal_take('a',1) <> 0 then raise exception 'First request blocked'; end if;
    if public.subtotal_take('full',1) not between 1 and 60 then raise exception 'No throttle'; end if;
    if public.subtotal_take('expired',1) <> 0 then raise exception 'Shared counters'; end if;
end
$$;
reset role;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select public.subtotal_open('USD','UTC');
insert into public.subtotal_limits values ('owner:'||encode(sha256(uuid_send(public.subtotal_owner())), 'hex'), 999999999, 599);
set local role authenticated;
do $$
declare
    w jsonb := public.subtotal_snapshot();
    cmd jsonb := jsonb_build_object('schemaVersion',1,'workspaceId',w->>'id',
        'operationId',gen_random_uuid(),'type','setCurrency','currency','EUR','expectedRevision',0);
begin
    perform public.subtotal_apply(cmd);
    perform public.subtotal_apply(cmd);
    begin
        perform public.subtotal_apply(cmd || jsonb_build_object('operationId',gen_random_uuid(),
            'currency','GBP','expectedRevision',1));
        raise exception 'Excess edit allowed';
    exception when sqlstate 'PT429' then null;
    end;
    if public.subtotal_snapshot()->>'revision' <> '1' then raise exception 'Edited while limited'; end if;
    begin
        perform public.subtotal_apply(cmd || jsonb_build_object('extra',repeat('x',4194304)));
        raise exception 'Oversized direct command allowed';
    exception when invalid_parameter_value then null;
    end;
    begin
        perform public.subtotal_batch(to_jsonb(array_fill(cmd,array[501])));
        raise exception 'Excess batch allowed';
    exception when invalid_parameter_value then null;
    end;
end
$$;
rollback;
