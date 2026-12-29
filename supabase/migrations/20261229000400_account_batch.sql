-- Each call retains the workspace lock until the entire request commits.
create function public.subtotal_batch(commands jsonb) returns bigint
language plpgsql security invoker set search_path = ''
as $$
declare
    item jsonb;
    result bigint;
begin
    if jsonb_typeof(commands) is distinct from 'array' or commands = '[]'::jsonb then
        raise invalid_parameter_value;
    end if;
    for item in select value from jsonb_array_elements(commands) loop
        result := public.subtotal_apply(item);
    end loop;
    return result;
end
$$;

revoke all on function public.subtotal_batch(jsonb) from public, anon;
grant execute on function public.subtotal_batch(jsonb) to authenticated;
