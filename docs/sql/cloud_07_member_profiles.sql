-- CLOUD-07: encrypted cross-named member profiles (owner names editor, editor names owner).
-- Apply ONLY after E.5.6 + cloud_03_5c3b4_realtime_signal_candidate.sql +
-- cloud_04_production_enable_candidate.sql under the non-superuser Supabase admin role.
-- Preserves public.sync_inc_step (MD5 d010b597b7cc21cae66b9fa09d01e3d0), RLS,
-- archive_members (2 UIDs) and zero-plaintext storage guarantees.

do $c7_precheck$
declare
  step_src text;
begin
  select prosrc into strict step_src
    from pg_proc
   where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure;
  if md5(step_src) <> 'd010b597b7cc21cae66b9fa09d01e3d0' then
    raise exception 'unexpected sync_inc_step E.5.6 prosrc';
  end if;
end $c7_precheck$;

create table if not exists public.archive_member_profiles (
  archive_id uuid not null references public.archives(id) on delete restrict,
  target_role text not null check (target_role in ('owner', 'editor')),
  updated_by_role text not null check (updated_by_role in ('owner', 'editor') and updated_by_role <> target_role),
  key_id text not null check (key_id ~ '^[0-9a-f]{64}$'),
  revision integer not null check (revision between 1 and 1000000),
  nonce text not null check (nonce ~ '^[A-Za-z0-9_-]{16}$'),
  ciphertext text not null check (length(ciphertext) between 22 and 4096 and ciphertext ~ '^[A-Za-z0-9_-]+$'),
  updated_at timestamptz not null default now(),
  primary key (archive_id, target_role)
);

alter table public.archive_member_profiles enable row level security;
revoke all on public.archive_member_profiles from public, anon, authenticated, service_role;
grant select, insert, update on public.archive_member_profiles to authenticated;

drop policy if exists archive_member_profiles_read_member on public.archive_member_profiles;
create policy archive_member_profiles_read_member on public.archive_member_profiles
  for select to authenticated
  using (exists (
    select 1 from public.archive_members m
    where m.archive_id = archive_member_profiles.archive_id
      and m.user_id = (select auth.uid())
  ));

drop policy if exists archive_member_profiles_insert_partner on public.archive_member_profiles;
create policy archive_member_profiles_insert_partner on public.archive_member_profiles
  for insert to authenticated
  with check (exists (
    select 1 from public.archive_members m
    where m.archive_id = archive_member_profiles.archive_id
      and m.user_id = (select auth.uid())
      and m.role = archive_member_profiles.updated_by_role
      and m.role <> archive_member_profiles.target_role
  ));

drop policy if exists archive_member_profiles_update_partner on public.archive_member_profiles;
create policy archive_member_profiles_update_partner on public.archive_member_profiles
  for update to authenticated
  using (exists (
    select 1 from public.archive_members m
    where m.archive_id = archive_member_profiles.archive_id
      and m.user_id = (select auth.uid())
      and m.role = archive_member_profiles.updated_by_role
      and m.role <> archive_member_profiles.target_role
  ))
  with check (exists (
    select 1 from public.archive_members m
    where m.archive_id = archive_member_profiles.archive_id
      and m.user_id = (select auth.uid())
      and m.role = archive_member_profiles.updated_by_role
      and m.role <> archive_member_profiles.target_role
  ));

do $c7_pub$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'archive_member_profiles'
     ) then
    alter publication supabase_realtime add table public.archive_member_profiles;
  end if;
end $c7_pub$;

