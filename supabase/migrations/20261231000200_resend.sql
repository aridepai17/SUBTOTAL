-- Private capability rotates on opt-out. Never include it in the preferences RPC.
alter table public.subtotal_reminder_settings
    add column unsubscribe_key uuid not null unique default gen_random_uuid();

create function public.subtotal_rotate_unsubscribe() returns trigger
language plpgsql set search_path='' as $$
begin
    if old.enabled and not new.enabled then new.unsubscribe_key:=gen_random_uuid(); end if;
    return new;
end
$$;
create trigger subtotal_rotate_unsubscribe before update of enabled on public.subtotal_reminder_settings
    for each row execute function public.subtotal_rotate_unsubscribe();

create table public.subtotal_mail (
    job uuid primary key references public.subtotal_reminders on delete cascade,
    correlation uuid not null unique default gen_random_uuid(),
    consent uuid not null,
    first_send timestamptz,
    provider_id uuid unique,
    received_at timestamptz
);
create table public.subtotal_mail_events (
    event_id text primary key check (length(event_id) between 1 and 200),
    job uuid not null references public.subtotal_mail on delete cascade,
    kind text not null check (kind in ('sent','delivery_delayed','delivered','failed','bounced','complained','suppressed')),
    occurred_at timestamptz not null
);
create index subtotal_mail_events_job on public.subtotal_mail_events(job,occurred_at);
alter table public.subtotal_mail enable row level security;
alter table public.subtotal_mail_events enable row level security;
revoke all on public.subtotal_mail,public.subtotal_mail_events from public,anon,authenticated,service_role;

create function public.subtotal_mail_stop(p_key uuid) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
    update public.subtotal_reminder_settings set enabled=false,version=gen_random_uuid()
    where unsubscribe_key=p_key and enabled returning owner_id into actor;
    if found then perform public.subtotal_reminder_invalidate(actor); end if;
end
$$;

create function public.subtotal_mail_context(p_job uuid,p_lease uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    result jsonb;
begin
    if not public.subtotal_reminder_ready(p_job,p_lease) then return null; end if;
    insert into public.subtotal_mail(job,consent)
        select j.id,s.unsubscribe_key from public.subtotal_reminders j
        join public.subtotal_reminder_settings s using(owner_id)
        where j.id=p_job and j.lease=p_lease and s.enabled
        on conflict(job) do update set consent=excluded.consent
        where subtotal_mail.first_send is null and subtotal_mail.consent<>excluded.consent;
    select jsonb_build_object('name',p.name,'trial',j.trial,'renewal',j.renewal,
        'token',s.unsubscribe_key,'tag',m.correlation,'received',m.provider_id is not null,
        'issuer',c.issuer,'subject',case when c.issuer is null then a.supabase_user_id::text else b.subject end)
    into result from public.subtotal_reminders j
    join public.subtotal_mail m on m.job=j.id
    join public.subtotal_reminder_settings s on s.owner_id=j.owner_id
    join public.subtotal_plans p on p.owner_id=j.owner_id and p.id=j.plan_id
    join public.subtotal_accounts a on a.id=j.owner_id
    left join public.subtotal_clerk_config c on true
    left join public.subtotal_clerk_bindings b on b.owner_id=j.owner_id and b.issuer=c.issuer
    where j.id=p_job and j.lease=p_lease and s.enabled;
    return result;
end
$$;

-- Prevent a rebuilt occurrence from being resent beyond Resend's 24-hour window.
create function public.subtotal_mail_begin(p_job uuid,p_lease uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
    update public.subtotal_mail m set first_send=coalesce(first_send,clock_timestamp())
    from public.subtotal_reminders j join public.subtotal_reminder_settings s using(owner_id)
    where m.job=j.id and j.id=p_job and m.provider_id is null and m.consent=s.unsubscribe_key
        and (m.first_send is null or m.first_send>clock_timestamp()-interval '23 hours')
        and public.subtotal_reminder_ready(p_job,p_lease);
    return found;
end
$$;

-- A signed event can arrive before the HTTP response, or replace a lost response.
-- Only a current worker can finish a lease. Retain provider evidence separately.
create function public.subtotal_mail_record(p_tag uuid,p_provider uuid,
    p_event text default null,p_kind text default null,p_at timestamptz default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare
    m public.subtotal_mail;
begin
    if p_provider is null then raise invalid_parameter_value; end if;
    update public.subtotal_mail set provider_id=p_provider,received_at=coalesce(received_at,clock_timestamp())
    where correlation=p_tag and first_send is not null and (provider_id is null or provider_id=p_provider)
    returning * into m;
    if not found then return false; end if;
    if p_event is not null then
        insert into public.subtotal_mail_events(event_id,job,kind,occurred_at)
        values(p_event,m.job,p_kind,p_at) on conflict(event_id) do nothing;
        if found and p_kind in ('bounced','complained','suppressed') then
            perform public.subtotal_mail_stop(m.consent);
        end if;
    end if;
    return true;
end
$$;

revoke all on function public.subtotal_rotate_unsubscribe(),public.subtotal_mail_stop(uuid),
    public.subtotal_mail_context(uuid,uuid),public.subtotal_mail_begin(uuid,uuid),
    public.subtotal_mail_record(uuid,uuid,text,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.subtotal_mail_stop(uuid),public.subtotal_mail_context(uuid,uuid),
    public.subtotal_mail_begin(uuid,uuid),public.subtotal_mail_record(uuid,uuid,text,text,timestamptz)
    to service_role;
