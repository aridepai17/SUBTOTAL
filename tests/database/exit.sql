begin;
do $$
declare
    a uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    b uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    rev bigint;
begin
    if has_function_privilege('authenticated','public.subtotal_begin_exit(uuid,bigint)','execute')
       or has_function_privilege('anon','public.subtotal_begin_exit(uuid,bigint)','execute')
       then raise exception 'Public deletion access'; end if;
    perform set_config('request.jwt.claim.sub',a::text,true);
    perform public.subtotal_open('USD','UTC');
    perform set_config('request.jwt.claim.sub',b::text,true);
    perform public.subtotal_open('USD','UTC');
    select revision into strict rev from public.subtotal_workspaces where owner_id=a;
    if public.subtotal_begin_exit(a,rev+1) then raise exception 'Stale deletion'; end if;
    perform public.subtotal_begin_exit(a,rev);
    perform public.subtotal_begin_exit(a,rev);
    perform set_config('request.jwt.claim.sub',a::text,true);
    if public.subtotal_snapshot()->>'deletionPending' is distinct from 'true' then raise exception 'Pending state missing'; end if;
    begin
        update public.subtotal_workspaces set revision=revision+1 where owner_id=a;
        raise exception 'Write during deletion';
    exception when insufficient_privilege then null;
    end;
    delete from auth.users where id=a;
    if exists(select from public.subtotal_workspaces where owner_id=a)
        or not exists(select from public.subtotal_workspaces where owner_id=b and not deletion_pending)
        then raise exception 'Incorrect cascade'; end if;
end $$;
rollback;
