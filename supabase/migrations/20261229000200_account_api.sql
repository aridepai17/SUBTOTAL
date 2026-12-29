-- A single statement reads one consistent version under the caller's policies.
create function public.subtotal_snapshot() returns jsonb
language sql stable security invoker set search_path = '' set timezone = 'UTC'
as $$
    select jsonb_build_object(
        'schemaVersion', w.schema_version, 'id', w.id, 'revision', w.revision,
        'context', jsonb_build_object('kind','account','ownerId',w.owner_id),
        'currency', w.currency, 'timeZone', w.time_zone, 'trackingStart', w.tracking_start,
        'preferences', jsonb_build_object('weekStartsOn',w.week_start,
            'dateFormat',w.date_format,'alertDays',w.alert_days),
        'plans', coalesce((
            select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                'id',p.id,'originId',p.origin_id,'workspaceId',p.workspace_id,
                'revision',p.revision,'name',p.name,'category',p.category,
                'createdAt',to_char(p.created_at,'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                'serviceKey',p.service_key,'tile',p.tile,'notes',p.notes,
                'website',p.website,'paymentNickname',p.nickname,
                'prices',(
                    select jsonb_agg(jsonb_build_object('effectiveFrom',effective_from,
                        'amountMinor',amount_minor) order by effective_from)
                    from public.subtotal_prices
                    where (owner_id,workspace_id,plan_id) = (p.owner_id,p.workspace_id,p.id)),
                'schedules',(
                    select jsonb_agg(jsonb_build_object('startsOn',starts_on,
                        'endsBefore',ends_before,'cycle',cycle,'anchor',anchor,
                        'trialStartsOn',trial_start) order by starts_on)
                    from public.subtotal_schedules
                    where (owner_id,workspace_id,plan_id) = (p.owner_id,p.workspace_id,p.id)),
                'lifecycle',coalesce((
                    select jsonb_agg(jsonb_build_object('startsOn',starts_on,
                        'endsBefore',ends_before,'kind',kind) order by starts_on)
                    from public.subtotal_lifecycle
                    where (owner_id,workspace_id,plan_id) = (p.owner_id,p.workspace_id,p.id)), '[]')
            )) order by p.created_at,p.id)
            from public.subtotal_plans p
            where (p.owner_id,p.workspace_id) = (w.owner_id,w.id)
        ), '[]')
    ) from public.subtotal_workspaces w where w.owner_id = auth.uid()
$$;

create function public.subtotal_open(p_currency text, p_zone text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
    actor uuid := auth.uid();
    result uuid;
begin
    if actor is null then raise insufficient_privilege; end if;
    if not exists (select from pg_catalog.pg_timezone_names where name = p_zone) then
        raise invalid_parameter_value;
    end if;
    insert into public.subtotal_workspaces(owner_id,currency,time_zone,tracking_start)
        values (actor,p_currency,p_zone,(now() at time zone p_zone)::date)
        on conflict (owner_id) do nothing;
    select id into strict result from public.subtotal_workspaces where owner_id = actor;
    return result;
exception when check_violation or not_null_violation then
    raise invalid_parameter_value;
end
$$;

-- The function owner can bypass RLS. Bind every query to the verified actor.
create function public.subtotal_apply(cmd jsonb) returns bigint
language plpgsql security definer set search_path = '' set timezone = 'UTC'
as $$
declare
    actor uuid := auth.uid();
    w public.subtotal_workspaces;
    receipt public.subtotal_operations;
    op uuid;
    fingerprint_bytes bytea := sha256(convert_to(cmd::text,'UTF8'));
    action text := cmd->>'type';
    plan jsonb := cmd->'plan';
    target uuid;
    item jsonb;
    prior date;
    first_price date;
    first_anchor date;
    iso_date constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
    new_currency text := cmd->>'currency';
    prefs jsonb := cmd->'preferences';
begin
    if actor is null then raise insufficient_privilege; end if;
    if cmd->'schemaVersion' is distinct from '1'::jsonb
       or cmd->>'operationId' is null or cmd->>'workspaceId' is null
       or jsonb_typeof(cmd->'expectedRevision') is distinct from 'number'
       or cmd ?| array['ownerId','owner_id','context'] then
        raise invalid_parameter_value;
    end if;
    op := (cmd->>'operationId')::uuid;
    select * into w from public.subtotal_workspaces
        where owner_id = actor and id = (cmd->>'workspaceId')::uuid for update;
    if not found then raise insufficient_privilege; end if;

    select * into receipt from public.subtotal_operations
        where owner_id = actor and workspace_id = w.id and operation_id = op;
    if found then
        if receipt.fingerprint <> fingerprint_bytes then
            raise exception 'Operation ID already used' using errcode = '22023';
        end if;
        return receipt.result_revision;
    end if;
    if cmd->'expectedRevision' <> to_jsonb(w.revision) then
        raise exception 'Stale workspace revision' using errcode = 'P0001';
    end if;

    if action = 'setPreferences' then
        w.week_start := prefs->>'weekStartsOn';
        w.date_format := prefs->>'dateFormat';
        w.alert_days := (prefs->>'alertDays')::integer;
    elsif action = 'setCurrency' or action = 'putPlan' then
        if new_currency is distinct from w.currency then
            if (action = 'putPlan' and cmd->'initializeCurrency' is distinct from 'true'::jsonb)
                or exists (select from public.subtotal_plans where owner_id = actor and workspace_id = w.id)
            then raise invalid_parameter_value; end if;
            w.currency := new_currency;
        end if;
    elsif action = 'deletePlan' then
        target := (cmd->>'planId')::uuid;
        delete from public.subtotal_plans where owner_id = actor and workspace_id = w.id and id = target;
        if not found then raise invalid_parameter_value; end if;
    else
        raise invalid_parameter_value;
    end if;

    if action = 'putPlan' then
        target := (plan->>'id')::uuid;
        if plan->>'workspaceId' is distinct from w.id::text
           or jsonb_typeof(plan->'lifecycle') is distinct from 'array'
           or jsonb_typeof(plan->'prices') is distinct from 'array'
           or jsonb_typeof(plan->'schedules') is distinct from 'array'
           or exists (select from public.subtotal_operations where owner_id = actor
                and workspace_id = w.id and deleted_plan_id = target)
        then raise invalid_parameter_value; end if;

        -- A replacement cascades only after identity and plan revision match.
        -- Any failure below rolls the old plan and its children back together.
        if plan->'revision' is distinct from '0'::jsonb then
            delete from public.subtotal_plans where owner_id = actor and workspace_id = w.id
                and id = target and origin_id = (plan->>'originId')::uuid
                and to_jsonb(revision) = plan->'revision'
                and created_at = (plan->>'createdAt')::timestamptz;
            if not found then raise exception 'Stale plan revision'; end if;
        end if;
        if jsonb_typeof(plan->'name') is distinct from 'string'
           or jsonb_typeof(plan->'category') is distinct from 'string'
           or jsonb_typeof(plan->'serviceKey') is distinct from 'string'
           or plan->>'createdAt' like '0000-%'
           or (plan->>'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:]+([.][0-9]+)?Z$'
        then raise invalid_parameter_value; end if;
        insert into public.subtotal_plans(owner_id,workspace_id,id,origin_id,revision,
            created_at,name,category,service_key,tile,nickname,website,notes)
        values (actor,w.id,target,(plan->>'originId')::uuid,w.revision+1,
            (plan->>'createdAt')::timestamptz,plan->>'name',plan->>'category',
            plan->>'serviceKey',plan->>'tile',plan->>'paymentNickname',plan->>'website',plan->>'notes');

        for item in select value from jsonb_array_elements(plan->'prices') loop
            if item->>'effectiveFrom' !~ iso_date or prior >= (item->>'effectiveFrom')::date
               or jsonb_typeof(item->'amountMinor') is distinct from 'number'
            then raise invalid_parameter_value; end if;
            prior := (item->>'effectiveFrom')::date;
            first_price := coalesce(first_price,prior);
            insert into public.subtotal_prices values (actor,w.id,target,prior,(item->>'amountMinor')::bigint);
        end loop;
        prior := null;
        for item in select value from jsonb_array_elements(plan->'schedules') loop
            if item->>'startsOn' !~ iso_date or item->>'endsBefore' !~ iso_date
               or prior > (item->>'startsOn')::date
            then raise invalid_parameter_value; end if;
            prior := coalesce((item->>'endsBefore')::date,'infinity');
            if item->>'anchor' !~ iso_date or item->>'trialStartsOn' !~ iso_date
            then raise invalid_parameter_value; end if;
            first_anchor := coalesce(first_anchor,(item->>'anchor')::date);
            insert into public.subtotal_schedules values (actor,w.id,target,(item->>'startsOn')::date,
                (item->>'endsBefore')::date,(item->>'anchor')::date,item->>'cycle',(item->>'trialStartsOn')::date);
        end loop;
        if first_price is null or first_anchor is null or first_price > first_anchor
        then raise invalid_parameter_value; end if;
        w.tracking_start := least(w.tracking_start,first_anchor);

        prior := null;
        for item in select value from jsonb_array_elements(plan->'lifecycle') loop
            if item->>'startsOn' !~ iso_date or item->>'endsBefore' !~ iso_date
               or prior > (item->>'startsOn')::date
            then raise invalid_parameter_value; end if;
            prior := coalesce((item->>'endsBefore')::date,'infinity');
            if item->>'kind' = 'cancelled' and item->>'endsBefore' is not null
               and not exists (select from public.subtotal_schedules where owner_id = actor
                   and workspace_id = w.id and plan_id = target and starts_on = prior)
            then raise invalid_parameter_value; end if;
            insert into public.subtotal_lifecycle values (actor,w.id,target,(item->>'startsOn')::date,
                (item->>'endsBefore')::date,item->>'kind');
        end loop;
    end if;

    update public.subtotal_workspaces set revision = w.revision+1, currency = w.currency,
        tracking_start = w.tracking_start, week_start = w.week_start,
        date_format = w.date_format, alert_days = w.alert_days
        where owner_id = actor and id = w.id;
    insert into public.subtotal_operations(owner_id,workspace_id,operation_id,
        expected_revision,result_revision,fingerprint,deleted_plan_id)
    values (actor,w.id,op,w.revision,w.revision+1,fingerprint_bytes,
        case when action = 'deletePlan' then target end);
    return w.revision+1;
exception
    -- Do not include the failing row, amounts or user text in API errors.
    when integrity_constraint_violation or data_exception then
        raise exception 'Invalid account command' using errcode = '22023';
end
$$;

revoke all on function public.subtotal_snapshot(), public.subtotal_open(text,text),
    public.subtotal_apply(jsonb) from public, anon;
grant execute on function public.subtotal_snapshot(), public.subtotal_open(text,text),
    public.subtotal_apply(jsonb) to authenticated;
