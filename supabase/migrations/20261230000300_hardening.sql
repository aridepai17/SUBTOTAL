-- Server admission and committed account edits share a fixed-minute counter.
create table public.subtotal_limits (
    bucket text primary key,
    period bigint not null,
    hits integer not null
);
create index subtotal_limits_period on public.subtotal_limits(period);
alter table public.subtotal_limits enable row level security;
revoke all on public.subtotal_limits from public, anon, authenticated;

create function public.subtotal_take(bucket_key text, ceiling_count integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
    stamp bigint := floor(extract(epoch from clock_timestamp()))::bigint;
    minute_id bigint := stamp / 60;
    used integer;
begin
    if bucket_key is null or length(bucket_key) not between 1 and 128
       or ceiling_count is null or ceiling_count not between 1 and 10000 then
        raise invalid_parameter_value;
    end if;
    delete from public.subtotal_limits where bucket in (
        select bucket from public.subtotal_limits where period < minute_id - 1
        order by period limit 32 for update skip locked
    );
    insert into public.subtotal_limits as l values (bucket_key,minute_id,1)
    on conflict (bucket) do update set period=greatest(l.period,minute_id),
        hits=case when l.period < minute_id then 1 else least(l.hits+1,10001) end
    returning hits into used;
    return case when used <= ceiling_count then 0 else 60 - stamp % 60 end;
end
$$;
revoke all on function public.subtotal_take(text,integer) from public,anon,authenticated;
grant execute on function public.subtotal_take(text,integer) to service_role;

-- Only a newly inserted receipt consumes capacity. Duplicate retries do not.
create function public.subtotal_limit_edits() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if public.subtotal_take('owner:' || encode(sha256(uuid_send(new.owner_id)), 'hex'), 600) > 0 then
        raise exception 'Edit limit' using errcode='PT429';
    end if;
    return new;
end
$$;
revoke all on function public.subtotal_limit_edits() from public,anon,authenticated;
create trigger subtotal_limit_edits before insert on public.subtotal_operations
    for each row execute function public.subtotal_limit_edits();

create or replace function public.subtotal_batch(commands jsonb) returns bigint
language plpgsql security invoker set search_path = '' as $$
declare
    item jsonb;
    result bigint;
begin
    if jsonb_typeof(commands) is distinct from 'array' then raise invalid_parameter_value; end if;
    if jsonb_array_length(commands) not between 1 and 500
       or octet_length(commands::text) > 4194304 then raise invalid_parameter_value; end if;
    for item in select value from jsonb_array_elements(commands) loop
        result := public.subtotal_apply(item);
    end loop;
    return result;
end
$$;

-- Bound direct Data API calls too. The original routine still resolves the
-- verified owner, checks the revision and handles idempotent receipts.
alter function public.subtotal_apply(jsonb) rename to subtotal_apply_internal;
revoke all on function public.subtotal_apply_internal(jsonb) from public,anon,authenticated;
create function public.subtotal_apply(cmd jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
begin
    if octet_length(cmd::text) > 4194304 then raise invalid_parameter_value; end if;
    return public.subtotal_apply_internal(cmd);
end
$$;
revoke all on function public.subtotal_apply(jsonb) from public,anon;
grant execute on function public.subtotal_apply(jsonb) to authenticated;
