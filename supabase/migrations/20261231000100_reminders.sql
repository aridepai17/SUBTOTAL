-- Email consent is independent of exported calendar alerts.
create table public.subtotal_reminder_settings (
    owner_id uuid primary key references public.subtotal_workspaces(owner_id) on delete cascade,
    enabled boolean not null,
    lead integer not null check (lead in (0,1,2,3,5,7,14)),
    version uuid not null default gen_random_uuid(),
    refresh_at timestamptz not null default now()
);
create index subtotal_reminder_refresh on public.subtotal_reminder_settings(refresh_at) where enabled;

-- Keep receipts across plan replacements. subtotal_apply deletes and reinserts
-- a plan during edits, so only the workspace owns the queue's lifetime.
create table public.subtotal_reminders (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references public.subtotal_reminder_settings on delete cascade,
    plan_id uuid not null,
    renewal date not null,
    trial boolean not null,
    due_at timestamptz not null,
    expires_at timestamptz not null,
    available_at timestamptz not null,
    state text not null default 'queued' check (state in
        ('queued','leased','retry','accepted','failed','cancelled','expired')),
    attempts integer not null default 0 check (attempts between 0 and 5),
    lease uuid,
    accepted_at timestamptz,
    unique(owner_id,plan_id,renewal),
    check ((state='leased') = (lease is not null))
);
create index subtotal_reminder_due on public.subtotal_reminders(available_at,id)
    where state in ('queued','leased','retry');
create index subtotal_reminder_expiry on public.subtotal_reminders(expires_at);
create table public.subtotal_reminder_attempts (
    job uuid references public.subtotal_reminders on delete cascade,
    attempt integer not null,
    started_at timestamptz not null,
    finished_at timestamptz,
    outcome text check (outcome in ('accepted','retry','failed','timeout','cancelled','expired')),
    primary key(job,attempt)
);
alter table public.subtotal_reminder_settings enable row level security;
alter table public.subtotal_reminders enable row level security;
alter table public.subtotal_reminder_attempts enable row level security;
revoke all on public.subtotal_reminder_settings, public.subtotal_reminders,
    public.subtotal_reminder_attempts from public,anon,authenticated,service_role;

create function public.subtotal_reminder_invalidate(actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
    with stopped as (
        update public.subtotal_reminders set state='cancelled',lease=null
        where owner_id=actor and state in ('queued','leased','retry')
        returning id,attempts
    )
    update public.subtotal_reminder_attempts a set finished_at=now(),outcome='cancelled'
    from stopped s where a.job=s.id and a.attempt=s.attempts and a.finished_at is null;
end
$$;

create function public.subtotal_reminder_changed() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    update public.subtotal_reminder_settings set refresh_at=now()
        where owner_id=new.owner_id and enabled;
    if found then perform public.subtotal_reminder_invalidate(new.owner_id); end if;
    return new;
end
$$;
create trigger subtotal_reminder_changed after update of revision,time_zone,deletion_pending
    on public.subtotal_workspaces for each row execute function public.subtotal_reminder_changed();

create function public.subtotal_reminder_preferences(p_enabled boolean default null,
    p_lead integer default null, p_version uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    actor uuid := public.subtotal_owner();
    pref public.subtotal_reminder_settings;
begin
    perform 1 from public.subtotal_workspaces where owner_id=actor and not deletion_pending for update;
    if not found then raise insufficient_privilege; end if;
    select * into pref from public.subtotal_reminder_settings where owner_id=actor;
    if p_enabled is not null then
        if p_version is distinct from pref.version then raise exception 'Stale preference'; end if;
        if p_lead is null or p_lead not in (0,1,2,3,5,7,14) then raise invalid_parameter_value; end if;
        if public.subtotal_take('reminder:'||actor,30)>0 then raise sqlstate 'PT429'; end if;
        if (pref.enabled,pref.lead) is distinct from (p_enabled,p_lead) then
            insert into public.subtotal_reminder_settings(owner_id,enabled,lead)
            values(actor,p_enabled,p_lead) on conflict(owner_id) do update
            set enabled=p_enabled,lead=p_lead,version=gen_random_uuid(),refresh_at=now()
            returning * into pref;
            perform public.subtotal_reminder_invalidate(actor);
        end if;
    end if;
    return jsonb_build_object('enabled',coalesce(pref.enabled,false),
        'lead',coalesce(pref.lead,2),'version',pref.version);
end
$$;

-- Match the original anchor, including short months and leap years.
create function public.subtotal_bills(anchor_day date, cycle_name text, target date)
returns boolean language sql immutable strict set search_path='' as $$
    select target>=anchor_day and case when cycle_name='weekly' then (target-anchor_day)%7=0
    else ((extract(year from target)-extract(year from anchor_day))*12+
          extract(month from target)-extract(month from anchor_day))::int %
          (case cycle_name when 'monthly' then 1 when 'quarterly' then 3 when 'yearly' then 12 end)=0
        and extract(day from target)=least(extract(day from anchor_day),
          extract(day from date_trunc('month',target::timestamp)+interval '1 month - 1 day')) end
$$;

create function public.subtotal_reminder_tick(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path='' as $$
declare
    r record;
    today date;
    processed integer := 0;
begin
    if p_now is null or not isfinite(p_now) then raise invalid_parameter_value; end if;
    -- Lock the settings row so a concurrent edit invalidates this projection
    -- after we commit. Work is bounded and independent across workers.
    for r in select s.owner_id,s.lead,w.time_zone,w.id from public.subtotal_reminder_settings s
        join public.subtotal_workspaces w using(owner_id)
        where s.enabled and s.refresh_at<=p_now and not w.deletion_pending
        order by s.refresh_at,s.owner_id limit 100 for update of s skip locked
    loop
        today := (p_now at time zone r.time_zone)::date;
        insert into public.subtotal_reminders as j
            (owner_id,plan_id,renewal,trial,due_at,available_at,expires_at)
        select r.owner_id,b.plan_id,d+r.lead,b.trial_start is not null and b.anchor=d+r.lead,
            (d+time '09:00') at time zone r.time_zone,
            (d+time '09:00') at time zone r.time_zone,
            (d+1)::timestamp at time zone r.time_zone
        from (values(today),(today+1)) days(d)
        join public.subtotal_schedules b on b.owner_id=r.owner_id and b.workspace_id=r.id
            and b.anchor<=d+r.lead and (b.ends_before is null or b.ends_before>d+r.lead)
            and public.subtotal_bills(b.anchor,b.cycle,d+r.lead)
        where not exists (select from public.subtotal_lifecycle l
            where (l.owner_id,l.workspace_id,l.plan_id)=(r.owner_id,r.id,b.plan_id)
            and l.starts_on<=d+r.lead and (l.ends_before is null or l.ends_before>d+r.lead))
        on conflict(owner_id,plan_id,renewal) do update
            set state='queued',trial=excluded.trial,due_at=excluded.due_at,
                available_at=greatest(excluded.due_at,case when j.attempts>0 then j.available_at else excluded.due_at end),
                expires_at=excluded.expires_at
            where j.state in ('cancelled','expired') and j.attempts<5;
        update public.subtotal_reminder_settings set refresh_at=(today+1)::timestamp at time zone r.time_zone
            where owner_id=r.owner_id;
        processed := processed+1;
    end loop;
    with ended as (
        update public.subtotal_reminders set state=case when expires_at<=p_now then 'expired' else 'failed' end,
            lease=null where id in (select id from public.subtotal_reminders
            where state in ('queued','retry','leased') and (expires_at<=p_now or
                (attempts>=5 and available_at<=p_now)) limit 1000 for update skip locked)
            returning id,attempts,state
    )
    update public.subtotal_reminder_attempts a set finished_at=p_now,
        outcome=case when e.state='expired' then 'expired' else 'timeout' end
        from ended e where a.job=e.id and a.attempt=e.attempts and a.finished_at is null;
    delete from public.subtotal_reminders where id in (select id from public.subtotal_reminders
        where expires_at<p_now-interval '45 days' limit 1000 for update skip locked);
    return processed;
end
$$;

create function public.subtotal_reminder_claim(p_limit integer default 20)
returns setof public.subtotal_reminders language plpgsql security definer set search_path='' as $$
declare
    j public.subtotal_reminders;
begin
    if p_limit is null or p_limit not between 1 and 100 then raise invalid_parameter_value; end if;
    for j in select * from public.subtotal_reminders where state in ('queued','retry','leased')
        and available_at<=now() and expires_at>now() and attempts<5
        order by available_at,id limit p_limit for update skip locked
    loop
        if j.state='leased' then
            update public.subtotal_reminder_attempts set outcome='timeout',finished_at=now()
                where job=j.id and attempt=j.attempts;
        end if;
        update public.subtotal_reminders set state='leased',lease=gen_random_uuid(),
            attempts=attempts+1,available_at=now()+interval '5 minutes'
            where id=j.id returning * into j;
        insert into public.subtotal_reminder_attempts(job,attempt,started_at) values(j.id,j.attempts,now());
        return next j;
    end loop;
end
$$;

create function public.subtotal_reminder_finish(p_job uuid,p_lease uuid,p_result text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
    j public.subtotal_reminders;
begin
    if p_result is null or p_result not in ('accepted','retry','failed') then raise invalid_parameter_value; end if;
    update public.subtotal_reminders set lease=null,
        state=case when p_result='retry' and attempts>=5 then 'failed' else p_result end,
        accepted_at=case when p_result='accepted' then now() end,
        available_at=now()+make_interval(mins=>power(2,attempts-1)::integer)
        where id=p_job and state='leased' and lease=p_lease and available_at>now() and expires_at>now()
        returning * into j;
    if not found then return false; end if;
    update public.subtotal_reminder_attempts set outcome=j.state,finished_at=now()
        where job=j.id and attempt=j.attempts;
    return true;
end
$$;

revoke all on function public.subtotal_reminder_invalidate(uuid),public.subtotal_reminder_changed(),
    public.subtotal_bills(date,text,date),public.subtotal_reminder_preferences(boolean,integer,uuid),
    public.subtotal_reminder_tick(timestamptz),public.subtotal_reminder_claim(integer),
    public.subtotal_reminder_finish(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.subtotal_reminder_preferences(boolean,integer,uuid) to authenticated;
grant execute on function public.subtotal_reminder_tick(timestamptz),public.subtotal_reminder_claim(integer),
    public.subtotal_reminder_finish(uuid,uuid,text) to service_role;

-- A worker must recheck its lease after recipient lookup and before sending.
create function public.subtotal_reminder_ready(p_job uuid,p_lease uuid)
returns boolean language sql security definer set search_path='' as $$
    select exists(
        select from public.subtotal_reminders j
        join public.subtotal_reminder_settings s using(owner_id)
        join public.subtotal_workspaces w using(owner_id)
        join public.subtotal_plans p on p.owner_id=j.owner_id and p.workspace_id=w.id and p.id=j.plan_id
        where j.id=p_job and j.state='leased' and j.lease=p_lease
            and j.available_at>clock_timestamp() and j.expires_at>clock_timestamp()
            and s.enabled and not w.deletion_pending
    )
$$;
revoke all on function public.subtotal_reminder_ready(uuid,uuid) from public,anon,authenticated;
grant execute on function public.subtotal_reminder_ready(uuid,uuid) to service_role;
