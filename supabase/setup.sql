-- Khaleeq Engineering app: database setup for Supabase.
-- Paste all of this into Supabase → SQL Editor → New query → Run.
-- It is safe to run more than once.

-- 1. Users and their roles ---------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text,
  role text not null default 'pending'
    check (role in ('pending', 'admin', 'office', 'engineer', 'blocked')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Role of the person who is logged in (used by the security rules below).
create or replace function public.my_role()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

-- Every new account gets a profile. The very first account becomes Admin;
-- everyone after that waits ("pending") until the Admin gives them a role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name, role)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(new.email, '@', 1)),
    case when exists (select 1 from public.profiles where role = 'admin') then 'pending' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts made before this setup was run also get a profile (the oldest one becomes Admin if there is none).
insert into public.profiles (id, email, name, role)
select u.id, u.email,
       coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), split_part(u.email, '@', 1)),
       case when row_number() over (order by u.created_at) = 1
             and not exists (select 1 from public.profiles where role = 'admin') then 'admin' else 'pending' end
from auth.users u
on conflict (id) do nothing;

drop policy if exists "profiles: read own or admin reads all" on public.profiles;
create policy "profiles: read own or admin reads all" on public.profiles
  for select using (id = auth.uid() or public.my_role() = 'admin');

drop policy if exists "profiles: admin changes roles" on public.profiles;
create policy "profiles: admin changes roles" on public.profiles
  for update using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

-- Admin may not remove their own admin role by mistake (there must always be an admin).
create or replace function public.keep_one_admin()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and new.role <> 'admin'
     and not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
    raise exception 'There must be at least one admin';
  end if;
  return new;
end $$;
drop trigger if exists profiles_keep_one_admin on public.profiles;
create trigger profiles_keep_one_admin before update on public.profiles
  for each row execute function public.keep_one_admin();

-- 2. Business data (invoices, khata, stock, expenses, settings, log) ------------
-- Every record is one row. Deleted records are kept with deleted = true so that
-- other devices learn about the delete.
create table if not exists public.records (
  id text primary key,
  coll text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create index if not exists records_updated_at on public.records (updated_at);
alter table public.records enable row level security;

create or replace function public.records_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- Only Admin and Office can see or change business data. Engineers cannot.
drop policy if exists "records: staff read" on public.records;
create policy "records: staff read" on public.records
  for select using (public.my_role() in ('admin', 'office'));

drop policy if exists "records: staff insert" on public.records;
create policy "records: staff insert" on public.records
  for insert with check (public.my_role() in ('admin', 'office'));

drop policy if exists "records: staff update" on public.records;
create policy "records: staff update" on public.records
  for update using (public.my_role() in ('admin', 'office'))
  with check (public.my_role() in ('admin', 'office'));

-- No one deletes rows directly; deletes are marked with deleted = true.

-- 3. Let the app (logged-in users) reach these tables. The security rules above
--    still decide what each person can see. Newer Supabase projects need this.
grant usage on schema public to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.records to authenticated;
grant execute on function public.my_role() to authenticated;

-- 4. Bill photos (purchases, expenses, khata) ------------------------------------
-- A private storage folder. Only Admin and Office can see, add or remove photos.
insert into storage.buckets (id, name, public)
values ('bills', 'bills', false)
on conflict (id) do nothing;

drop policy if exists "bills: staff read" on storage.objects;
create policy "bills: staff read" on storage.objects for select to authenticated
  using (bucket_id = 'bills' and public.my_role() in ('admin', 'office'));

drop policy if exists "bills: staff add" on storage.objects;
create policy "bills: staff add" on storage.objects for insert to authenticated
  with check (bucket_id = 'bills' and public.my_role() in ('admin', 'office'));

drop policy if exists "bills: staff change" on storage.objects;
create policy "bills: staff change" on storage.objects for update to authenticated
  using (bucket_id = 'bills' and public.my_role() in ('admin', 'office'))
  with check (bucket_id = 'bills' and public.my_role() in ('admin', 'office'));

drop policy if exists "bills: staff remove" on storage.objects;
create policy "bills: staff remove" on storage.objects for delete to authenticated
  using (bucket_id = 'bills' and public.my_role() in ('admin', 'office'));

select 'Setup complete ✔' as result;
