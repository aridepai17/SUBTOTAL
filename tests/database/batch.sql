begin;
set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
do $$
declare
    w uuid := public.subtotal_open('USD','UTC');
    first_cmd jsonb := jsonb_build_object('schemaVersion',1,'workspaceId',w,
        'operationId',gen_random_uuid(),'type','setCurrency','currency','EUR','expectedRevision',0);
    second_cmd jsonb := first_cmd || jsonb_build_object('operationId',gen_random_uuid(),'currency','GBP');
    batch jsonb;
begin
    begin
        perform public.subtotal_batch(jsonb_build_array(first_cmd,second_cmd));
        raise exception 'Accepted stale batch' using errcode = 'XX000';
    exception when sqlstate 'P0001' then null;
    end;
    if public.subtotal_snapshot()->>'currency' <> 'USD' then raise exception 'Partial write'; end if;
    batch := jsonb_build_array(first_cmd,second_cmd || '{"expectedRevision":1}'::jsonb);
    perform public.subtotal_batch(batch);
    perform public.subtotal_batch(batch);
    if public.subtotal_snapshot()->>'revision' <> '2' or public.subtotal_snapshot()->>'currency' <> 'GBP'
        then raise exception 'Batch replay failed'; end if;
end
$$;
rollback;
