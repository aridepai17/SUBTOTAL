set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
do $$
declare
    saved jsonb := public.subtotal_snapshot();
    website text;
    cmd jsonb;
    rev bigint;
begin
    foreach website in array array[
        'https://münchen.example', 'https://[2001:db8::1]/',
        'https://example.org/a b', 'https://example.org/?email=a@b',
        'HTTPS://example.org:8443/path', 'https://%65xample.org',
        'https://@example.org', 'https:///example.org'
    ] loop
        rev := (saved->>'revision')::bigint;
        cmd := jsonb_build_object('type','putPlan','schemaVersion',1,
            'workspaceId',saved->>'id','currency',saved->>'currency',
            'operationId',gen_random_uuid(),'expectedRevision',rev,
            'plan',jsonb_set(saved#>'{plans,0}', '{website}',to_jsonb(website)));
        if public.subtotal_apply(cmd) <> rev+1 then raise exception 'Website save failed'; end if;
        saved := public.subtotal_snapshot();
        if saved#>>'{plans,0,website}' is distinct from website then
            raise exception 'Website did not round-trip';
        end if;
    end loop;
    foreach website in array array[
        'http://example.org','javascript:alert(1)','https://',
        'https://user@example.org','https://user:pass@example.org',
        E'https://us\ter@example.org', 'https://[not-an-ip]/'
    ] loop
        cmd := jsonb_build_object('type','putPlan','schemaVersion',1,
            'workspaceId',saved->>'id','currency',saved->>'currency',
            'operationId',gen_random_uuid(),'expectedRevision',saved->'revision',
            'plan',jsonb_set(saved#>'{plans,0}', '{website}',to_jsonb(website)));
        begin
            perform public.subtotal_apply(cmd);
            raise exception 'Invalid website accepted';
        exception when invalid_parameter_value then null;
        end;
        if public.subtotal_snapshot() is distinct from saved then
            raise exception 'Rejected website changed saved plan';
        end if;
    end loop;
end
$$;
reset role;
