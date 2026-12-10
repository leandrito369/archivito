-- CLOUD-03.5C3B4 additive candidate: opaque Realtime revision signal (zero plaintext).
-- Compatible with non-superuser Supabase admin (postgres); does not modify sync_inc_step.
create table public.archive_sync_signals (
  archive_id uuid not null references public.archives(id) on delete restrict,
  memory_id uuid not null,
  operation_id uuid not null,
  revision bigint not null check (revision between 1 and 9007199254740991),
  updated_at timestamptz not null default now(),
  primary key (archive_id, memory_id)
);

alter table public.archive_sync_signals enable row level security;
revoke all on public.archive_sync_signals from public, anon, authenticated, service_role;
grant select on public.archive_sync_signals to authenticated;

create policy archive_sync_signals_read_member on public.archive_sync_signals
  for select to authenticated
  using (exists (
    select 1 from public.archive_members m
    where m.archive_id = archive_sync_signals.archive_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'editor')
  ));

-- Trigger function owned by the deploying admin (postgres). Zero dynamic SQL,
-- fixed destination table, and strictly opaque UUID/revision values only.
create function archivito_inc_cert_candidate.publish_sync_signal()
returns trigger language plpgsql security definer set search_path = '' as $rt_signal$
begin
  insert into public.archive_sync_signals(archive_id, memory_id, operation_id, revision, updated_at)
  values (new.archive_id, new.memory_id, new.operation_id, new.revision, clock_timestamp())
  on conflict (archive_id, memory_id) do update
    set operation_id = excluded.operation_id,
        revision = excluded.revision,
        updated_at = excluded.updated_at;
  return new;
end $rt_signal$;

revoke all on function archivito_inc_cert_candidate.publish_sync_signal()
  from public, anon, authenticated, service_role;

create trigger inc_heads_publish_signal
  after insert or update on archivito_inc.heads
  for each row execute function archivito_inc_cert_candidate.publish_sync_signal();

do $rt_pub$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'archive_sync_signals'
     ) then
    alter publication supabase_realtime add table public.archive_sync_signals;
  end if;
end $rt_pub$;
