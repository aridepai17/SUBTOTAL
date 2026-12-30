-- The preceding concurrency suite installs dblink in this disposable cluster.
do $$
declare
    conn text := format('dbname=%L user=%L port=%L host=%L',
        current_database(),session_user,current_setting('port'),
        coalesce(host(inet_server_addr()),current_setting('unix_socket_directories')));
    a uuid;
    b uuid;
    actor uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
begin
    perform dblink_connect('scheduler',conn);
    perform dblink_connect('sender',conn);
    perform dblink_exec('scheduler',format(
        'insert into public.subtotal_reminder_settings(owner_id,enabled,lead) values(%L,true,2)',actor));
    perform dblink_exec('scheduler',format(
        'insert into public.subtotal_reminders(owner_id,plan_id,renewal,trial,due_at,available_at,expires_at)
        select %L,gen_random_uuid(),current_date+2,false,now(),now(),now()+interval ''1 hour''
        from generate_series(1,2)',actor));
    perform dblink_exec('scheduler','set role service_role');
    perform dblink_exec('sender','set role service_role');
    perform dblink_exec('sender','set statement_timeout = ''3s''');
    perform dblink_exec('scheduler','begin');
    select id into strict a from dblink('scheduler','select id from public.subtotal_reminder_claim(1)') as t(id uuid);
    select id into strict b from dblink('sender','select id from public.subtotal_reminder_claim(2)') as t(id uuid);
    if a=b then raise exception 'Duplicate concurrent claim'; end if;
    perform dblink_exec('scheduler','commit');
    perform dblink_disconnect('scheduler');
    perform dblink_disconnect('sender');
    delete from public.subtotal_reminder_settings where owner_id=actor;
end
$$;
