-- All child references include the owner. Plan IDs may repeat across accounts.
create table public.subtotal_workspaces (
    owner_id uuid primary key references auth.users(id) on delete cascade,
    id uuid not null default gen_random_uuid() unique,
    schema_version integer not null default 1 check (schema_version = 1),
    revision bigint not null default 0 check (revision between 0 and 9007199254740991),
    currency text not null check (currency in
        ('USD','EUR','JPY','GBP','CNY','CHF','AUD','CAD','HKD','SGD','INR')),
    time_zone text not null,
    tracking_start date not null check (tracking_start between '0001-01-01' and '9999-12-31'),
    week_start text not null default 'monday' check (week_start in ('sunday','monday')),
    date_format text not null default 'day-first' check (date_format in ('day-first','month-first','iso')),
    alert_days integer not null default 3 check (alert_days >= 0),
    unique (owner_id, id)
);

create table public.subtotal_plans (
    owner_id uuid not null,
    workspace_id uuid not null,
    id uuid not null,
    origin_id uuid not null,
    revision bigint not null check (revision between 1 and 9007199254740991),
    created_at timestamptz not null check (isfinite(created_at)),
    name text not null check (name ~ '[^[:space:]]'),
    category text not null check (category ~ '[^[:space:]]'),
    service_key text not null check (service_key ~ '[^[:space:]]'),
    tile text not null check (tile ~ '^#[0-9a-fA-F]{6}$'),
    nickname text check (nickname ~ '[^[:space:]]'),
    website text check (website ~* '^https://[a-z0-9.-]+(:[0-9]+)?([/?#][^[:space:]]*)?$'),
    notes text,
    primary key (owner_id, workspace_id, id),
    unique (owner_id, workspace_id, origin_id),
    foreign key (owner_id, workspace_id)
        references public.subtotal_workspaces(owner_id, id) on delete cascade
);

create table public.subtotal_prices (
    owner_id uuid not null,
    workspace_id uuid not null,
    plan_id uuid not null,
    effective_from date not null check (effective_from between '0001-01-01' and '9999-12-31'),
    amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
    primary key (owner_id, workspace_id, plan_id, effective_from),
    foreign key (owner_id, workspace_id, plan_id)
        references public.subtotal_plans on delete cascade
);

create table public.subtotal_schedules (
    owner_id uuid not null,
    workspace_id uuid not null,
    plan_id uuid not null,
    starts_on date not null check (starts_on >= '0001-01-01'),
    ends_before date check (ends_before <= '9999-12-31'),
    anchor date not null check (anchor <= '9999-12-31'),
    cycle text not null check (cycle in ('weekly','monthly','quarterly','yearly')),
    trial_start date,
    check (starts_on <= anchor and (ends_before is null or anchor < ends_before)),
    check (trial_start is null or (trial_start = starts_on and trial_start < anchor)),
    primary key (owner_id, workspace_id, plan_id, starts_on),
    foreign key (owner_id, workspace_id, plan_id)
        references public.subtotal_plans on delete cascade
);

create table public.subtotal_lifecycle (
    owner_id uuid not null,
    workspace_id uuid not null,
    plan_id uuid not null,
    starts_on date not null check (starts_on between '0001-01-01' and '9999-12-31'),
    ends_before date check (ends_before > starts_on and ends_before <= '9999-12-31'),
    kind text not null check (kind in ('paused','cancelled')),
    primary key (owner_id, workspace_id, plan_id, starts_on),
    foreign key (owner_id, workspace_id, plan_id)
        references public.subtotal_plans on delete cascade
);

-- Deletion receipts survive the plan. Never retain a copy of its private fields.
create table public.subtotal_operations (
    owner_id uuid not null,
    workspace_id uuid not null,
    operation_id uuid not null,
    expected_revision bigint not null check (expected_revision >= 0),
    result_revision bigint not null check (result_revision = expected_revision + 1),
    sync_state text not null default 'committed' check (sync_state = 'committed'),
    fingerprint bytea not null,
    deleted_plan_id uuid,
    primary key (owner_id, workspace_id, operation_id),
    unique (owner_id, workspace_id, result_revision),
    unique (owner_id, workspace_id, deleted_plan_id),
    foreign key (owner_id, workspace_id)
        references public.subtotal_workspaces(owner_id, id) on delete cascade
);

-- A policy alone must never authorize direct writes around the revision lock.
do $$
declare
    t text;
begin
    foreach t in array array['subtotal_workspaces','subtotal_plans','subtotal_prices',
        'subtotal_schedules','subtotal_lifecycle','subtotal_operations']
    loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant select on public.%I to authenticated', t);
        execute format('create policy own_rows on public.%I for all to authenticated
            using (owner_id = (select auth.uid()))
            with check (owner_id = (select auth.uid()))', t);
    end loop;
end
$$;
