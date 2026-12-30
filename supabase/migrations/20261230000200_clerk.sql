-- The singleton is empty until the operator enables Clerk. Only one issuer
-- can own the project. Never derive it from a client-supplied URL.
create table public.subtotal_clerk_config (
    singleton boolean primary key default true check (singleton),
    issuer text not null unique check (issuer ~ '^https://[a-zA-Z0-9.-]+$')
);
create table public.subtotal_clerk_bindings (
    issuer text not null references public.subtotal_clerk_config(issuer),
    subject text not null check (subject ~ '^user_[A-Za-z0-9]{1,128}$'),
    owner_id uuid not null unique references public.subtotal_accounts(id) on delete cascade,
    primary key (issuer,subject)
);
-- A late session request must never recreate an account after deletion.
create table public.subtotal_clerk_retired (fingerprint bytea primary key);
alter table public.subtotal_clerk_config enable row level security;
alter table public.subtotal_clerk_bindings enable row level security;
alter table public.subtotal_clerk_retired enable row level security;
revoke all on public.subtotal_clerk_config, public.subtotal_clerk_bindings,
    public.subtotal_clerk_retired from public, anon, authenticated;

alter table public.subtotal_accounts
    drop constraint subtotal_accounts_supabase_user_id_fkey,
    alter column supabase_user_id drop not null,
    add foreign key (supabase_user_id) references auth.users(id) on delete set null;

-- Keep legacy cleanup until cutover. Removing an old Auth identity must
-- never remove a linked Clerk workspace.
create function public.subtotal_unlink_legacy() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if not exists (select from public.subtotal_clerk_bindings where owner_id=new.id) then
        delete from public.subtotal_accounts where id=new.id;
    end if;
    return null;
end
$$;
revoke all on function public.subtotal_unlink_legacy() from public,anon,authenticated;
create trigger subtotal_unlink_legacy after update of supabase_user_id on public.subtotal_accounts
    for each row when (old.supabase_user_id is not null and new.supabase_user_id is null)
    execute function public.subtotal_unlink_legacy();

create or replace function public.subtotal_register_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    if not exists (select from public.subtotal_clerk_config) then
        insert into public.subtotal_accounts(supabase_user_id) values (new.id);
    end if;
    return new;
end
$$;

create or replace function public.subtotal_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
    configured text;
    claims jsonb;
begin
    select issuer into configured from public.subtotal_clerk_config;
    if configured is null then
        return (select id from public.subtotal_accounts where supabase_user_id=auth.uid());
    end if;
    claims := auth.jwt();
    if claims->>'iss' is distinct from configured
       or claims->>'role' is distinct from 'authenticated' then return null; end if;
    return (select owner_id from public.subtotal_clerk_bindings
        where issuer=configured and subject=claims->>'sub');
end
$$;

-- Only the verified server provisions an account. An operator can bind an
-- existing owner in the SQL editor after independently verifying both IDs.
create function public.subtotal_clerk_bind(p_issuer text, p_subject text, p_existing uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
    actor uuid;
    identity_key text := p_issuer || ':' || p_subject;
begin
    if not exists (select from public.subtotal_clerk_config where issuer=p_issuer)
       or p_subject is null or p_subject !~ '^user_[A-Za-z0-9]{1,128}$'
    then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(hashtextextended(identity_key,0));
    if exists (select from public.subtotal_clerk_retired
        where fingerprint=sha256(convert_to(identity_key,'UTF8'))) then
        raise insufficient_privilege;
    end if;
    select owner_id into actor from public.subtotal_clerk_bindings
        where issuer=p_issuer and subject=p_subject;
    if found then
        if p_existing is not null and actor <> p_existing then raise insufficient_privilege; end if;
        return actor;
    end if;
    if p_existing is null then
        insert into public.subtotal_accounts default values returning id into actor;
    else
        select id into strict actor from public.subtotal_accounts
            where id=p_existing and supabase_user_id is not null for update;
        if exists (select from public.subtotal_workspaces where owner_id=actor and deletion_pending)
        then raise insufficient_privilege; end if;
    end if;
    insert into public.subtotal_clerk_bindings values (p_issuer,p_subject,actor);
    return actor;
end
$$;
revoke all on function public.subtotal_clerk_bind(text,text,uuid) from public,anon,authenticated,service_role;

create function public.subtotal_clerk_provision(p_issuer text,p_subject text) returns uuid
language sql security definer set search_path = '' as $$
    select public.subtotal_clerk_bind(p_issuer,p_subject,null)
$$;

-- Tombstone first, then remove the internal account in the same transaction.
-- Retire legacy Auth users separately during the operator cutover. Do not retain
-- deleted profile or billing data in the tombstone.
create function public.subtotal_clerk_retire(p_issuer text,p_subject text) returns void
language plpgsql security definer set search_path = '' as $$
declare
    identity_key text := p_issuer || ':' || p_subject;
begin
    if not exists (select from public.subtotal_clerk_config where issuer=p_issuer)
       or p_subject is null or p_subject !~ '^user_[A-Za-z0-9]{1,128}$'
    then raise insufficient_privilege; end if;
    perform pg_advisory_xact_lock(hashtextextended(identity_key,0));
    insert into public.subtotal_clerk_retired values (sha256(convert_to(identity_key,'UTF8')))
        on conflict do nothing;
    delete from public.subtotal_accounts where id = (
        select owner_id from public.subtotal_clerk_bindings
        where issuer=p_issuer and subject=p_subject);
end
$$;
revoke all on function public.subtotal_clerk_provision(text,text),
    public.subtotal_clerk_retire(text,text) from public,anon,authenticated;
grant execute on function public.subtotal_clerk_provision(text,text),
    public.subtotal_clerk_retire(text,text) to service_role;
