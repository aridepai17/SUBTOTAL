-- Seed a real pre-migration account, plan and receipt. Keep the expected
-- snapshot and original command across the migration's database connection.
insert into auth.users values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
create table public.test_legacy_identity (snapshot jsonb, command jsonb);
do $$
declare
    actor uuid := 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    w uuid;
    cmd jsonb;
begin
    perform set_config('request.jwt.claim.sub',actor::text,true);
    w := public.subtotal_open('USD','UTC');
    cmd := jsonb_build_object('type','putPlan','schemaVersion',1,'workspaceId',w,
        'operationId',gen_random_uuid(),'expectedRevision',0,'currency','USD',
        'plan',jsonb_build_object('id',gen_random_uuid(),'originId',gen_random_uuid(),
            'workspaceId',w,'revision',0,'name','Legacy plan','category','Other',
            'tile','#112233','serviceKey','legacy','createdAt','2025-01-01T00:00:00Z',
            'prices','[{"effectiveFrom":"2025-01-01","amountMinor":799}]'::jsonb,
            'schedules','[{"startsOn":"2025-01-01","anchor":"2025-01-01","cycle":"monthly"}]'::jsonb,
            'lifecycle','[{"kind":"paused","startsOn":"2025-02-01","endsBefore":"2025-03-01"}]'::jsonb));
    perform public.subtotal_apply(cmd);
    insert into public.test_legacy_identity values (public.subtotal_snapshot(),cmd);
end
$$;
