-- Full URL parsing belongs to the shared TypeScript plan schema. This
-- database guard checks HTTPS and excludes credentials in the authority.
-- Normalize parser-ignored whitespace and slash variants only for the
-- check; keep the original value in the snapshot.
alter table public.subtotal_plans
    drop constraint subtotal_plans_website_check,
    add constraint subtotal_plans_website_check check (
        translate(
            regexp_replace(
                regexp_replace(website, E'[\t\r\n]', '', 'g'),
                '^[[:cntrl:] ]+|[[:cntrl:] ]+$', '', 'g'
            ), chr(92), '/'
        ) ~* '^https:/*(:?@)?(\[[0-9a-f:.]+\]|[^:/?#@[:space:]\[\]<>]+)(:[0-9]*)?([/?#].*)?$'
    );
