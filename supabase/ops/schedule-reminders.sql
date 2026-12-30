-- Run once on the intended project after enabling Supabase Cron.
do $$
begin
    if exists(select from cron.job where jobname='subtotal-reminders-v1') then
        raise exception 'Inspect the existing subtotal-reminders-v1 job before making changes';
    end if;
    perform cron.schedule('subtotal-reminders-v1','* * * * *',
        'select public.subtotal_reminder_tick();');
end
$$;
