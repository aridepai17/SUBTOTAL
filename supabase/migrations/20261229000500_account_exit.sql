-- Use the same row lock as subtotal_apply. The final revision update
-- rolls the entire RPC back if deletion has already started.
alter table public.subtotal_workspaces add column deletion_pending boolean not null default false;

create function public.subtotal_guard_exit() returns trigger
language plpgsql set search_path = '' as $$
begin
    if old.deletion_pending then
        raise exception 'Account deletion pending' using errcode = '42501';
    end if;
    return new;
end
$$;
revoke all on function public.subtotal_guard_exit() from public, anon, authenticated;
create trigger subtotal_exit before update on public.subtotal_workspaces
    for each row execute function public.subtotal_guard_exit();

create function public.subtotal_begin_exit(actor uuid, expected bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
    w public.subtotal_workspaces;
begin
    select * into strict w from public.subtotal_workspaces where owner_id = actor for update;
    if w.deletion_pending then return true; end if;
    if w.revision is distinct from expected then return false; end if;
    update public.subtotal_workspaces set deletion_pending = true where owner_id = actor;
    return true;
end
$$;
revoke all on function public.subtotal_begin_exit(uuid,bigint) from public, anon, authenticated;
grant execute on function public.subtotal_begin_exit(uuid,bigint) to service_role;

-- Keep normal snapshots unchanged. Expose an unfinished exit on every device.
alter function public.subtotal_snapshot() rename to subtotal_snapshot_data;
create function public.subtotal_snapshot() returns jsonb
language sql stable security invoker set search_path = '' as $$
    select public.subtotal_snapshot_data() ||
        case when deletion_pending then '{"deletionPending":true}'::jsonb else '{}'::jsonb end
    from public.subtotal_workspaces where owner_id = auth.uid()
$$;
revoke all on function public.subtotal_snapshot() from public, anon;
grant execute on function public.subtotal_snapshot() to authenticated;
