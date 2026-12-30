-- Disposable cluster only. Simulate the identity supplied by Supabase.
create role authenticated nologin;
create role anon nologin;
create role service_role nologin;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated, anon;
insert into auth.users values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
                              ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
create function auth.jwt() returns jsonb language sql stable as $$
    select nullif(current_setting('request.jwt.claims',true),'')::jsonb
$$;
