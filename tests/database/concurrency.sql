-- dblink is installed only in the disposable database, not in production.
create extension dblink;

-- Return a structured conflict result; unexpected errors still fail the test.
create function public.test_apply(cmd jsonb) returns text language plpgsql as $$
begin
    return public.subtotal_apply(cmd)::text;
exception when sqlstate 'P0001' then
    if sqlerrm <> 'Stale workspace revision' then raise; end if;
    return 'conflict';
end
$$;

-- Race starts after the helper and extension are committed.
do $$
declare
    conn text := format('dbname=%L user=%L port=%L host=%L',
        current_database(), session_user, current_setting('port'),
        coalesce(host(inet_server_addr()), current_setting('unix_socket_directories')));
    actor uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    w public.subtotal_workspaces;
    first_cmd jsonb;
    second_cmd jsonb;
    same_operation boolean;
    first_result text;
    second_result text;
    first_pid int;
    second_pid int;
    before_count bigint;
    deadline timestamptz;
begin
    perform dblink_connect('writer_a',conn);
    perform dblink_connect('writer_b',conn);
    perform dblink_exec('writer_a','set role authenticated');
    perform dblink_exec('writer_b','set role authenticated');
    perform dblink_exec('writer_a',format('set request.jwt.claim.sub = %L',actor));
    perform dblink_exec('writer_b',format('set request.jwt.claim.sub = %L',actor));
    perform dblink_exec('writer_a','set statement_timeout = ''15s''');
    perform dblink_exec('writer_b','set statement_timeout = ''15s''');
    select pid into first_pid from dblink('writer_a','select pg_backend_pid()') as t(pid int);
    select pid into second_pid from dblink('writer_b','select pg_backend_pid()') as t(pid int);

    foreach same_operation in array array[false,true] loop
        select * into strict w from public.subtotal_workspaces where owner_id = actor;
        select count(*) into before_count from public.subtotal_operations where owner_id = actor;
        first_cmd := jsonb_build_object('type','setPreferences','schemaVersion',1,
            'workspaceId',w.id,'operationId',gen_random_uuid(),'expectedRevision',w.revision,
            'preferences',jsonb_build_object('weekStartsOn','sunday','dateFormat','iso','alertDays',7));
        second_cmd := case when same_operation then first_cmd else
            first_cmd || jsonb_build_object('operationId',gen_random_uuid(),
                'preferences',jsonb_build_object('weekStartsOn','monday','dateFormat','day-first','alertDays',14))
            end;
        perform dblink_exec('writer_a','begin');
        select result into first_result from dblink('writer_a',
            format('select public.test_apply(%L::jsonb)',first_cmd)) as t(result text);
        if dblink_send_query('writer_b',format('select public.test_apply(%L::jsonb)',second_cmd)) <> 1 then
            raise exception 'Unable to start competing write';
        end if;

        -- Observe an actual lock wait before allowing the winner to commit.
        -- A missing lock or early return fails rather than relying on sleeps.
        deadline := clock_timestamp() + interval '5 seconds';
        loop
            exit when first_pid = any(pg_blocking_pids(second_pid));
            if dblink_is_busy('writer_b') = 0 or clock_timestamp() >= deadline then
                raise exception 'Competing command did not wait for the first writer';
            end if;
            perform pg_sleep(0.02);
        end loop;
        perform dblink_exec('writer_a','commit');
        select result into second_result from dblink_get_result('writer_b') as t(result text);
        -- Drain the final result marker before reusing this connection.
        perform * from dblink_get_result('writer_b') as t(result text);

        if first_result is distinct from (w.revision+1)::text
            or second_result is distinct from (case when same_operation then first_result else 'conflict' end)
        then raise exception 'Unexpected competing write results'; end if;
        if not exists (select from public.subtotal_workspaces where owner_id = actor
            and revision = w.revision+1 and alert_days = 7 and week_start = 'sunday' and date_format = 'iso')
            or (select count(*) from public.subtotal_operations where owner_id = actor) <> before_count+1
            or not exists (select from public.subtotal_operations where owner_id = actor
                and operation_id = (first_cmd->>'operationId')::uuid
                and result_revision = w.revision+1)
        then raise exception 'Competing write changed revision, receipt or preferences twice'; end if;
    end loop;
    perform dblink_disconnect('writer_a');
    perform dblink_disconnect('writer_b');
exception when others then
    -- Disconnecting also rolls back an open transaction on failure.
    if 'writer_a' = any(dblink_get_connections()) then perform dblink_disconnect('writer_a'); end if;
    if 'writer_b' = any(dblink_get_connections()) then perform dblink_disconnect('writer_b'); end if;
    raise;
end
$$;
