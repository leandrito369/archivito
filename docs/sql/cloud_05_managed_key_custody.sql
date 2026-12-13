-- CLOUD-05 (ADR-0004): optional managed key custody for Google-only sign-in.
-- Apply ONLY after E.5.6 + cloud_03_5c3b4_realtime_signal_candidate.sql + cloud_04_production_enable_candidate.sql
-- under the non-superuser Supabase admin role (postgres).
-- Preserves public.sync_inc_step (MD5 d010b597b7cc21cae66b9fa09d01e3d0), RLS,
-- auth.sessions FOR SHARE lock, archive_members (2 UIDs) and offline v4 backups.

do $c5_precheck$
declare
  step_src text;
begin
  select prosrc into strict step_src
    from pg_proc
   where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure;
  if md5(step_src) <> 'd010b597b7cc21cae66b9fa09d01e3d0' then
    raise exception 'unexpected sync_inc_step E.5.6 prosrc';
  end if;
end $c5_precheck$;

create table if not exists archivito_inc_cert_candidate.managed_keys (
  archive_id uuid primary key references public.archives(id) on delete restrict,
  recovery_code text not null check (recovery_code ~ '^archivito1\.[A-Za-z0-9_-]{43}\.[0-9a-f]{8}$'),
  updated_at timestamptz not null default now()
);

alter table archivito_inc_cert_candidate.managed_keys enable row level security;
revoke all on archivito_inc_cert_candidate.managed_keys
  from public, anon, authenticated, service_role, archivito_cert_executor;

-- Guarded RPC: releases the 256-bit recovery code ONLY to an authenticated member
-- (owner/editor) with a live auth.sessions row, an open archive gate, and a matching
-- archive key_fingerprint checksum. Returns NULL if the archive uses manual entry.
create or replace function public.archivito_fetch_managed_key(p_archive uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $c5_fetch$
declare
  c_denied constant text := 'managed key denied';
  v_uid uuid;
  v_claims_raw text;
  v_session_txt text;
  v_fp text;
  v_code text;
begin
  v_uid := auth.uid();
  if v_uid is null or p_archive is null then
    raise insufficient_privilege using message = c_denied;
  end if;

  v_claims_raw := nullif(current_setting('request.jwt.claims', true), '');
  if v_claims_raw is not null then
    v_session_txt := nullif(v_claims_raw::jsonb ->> 'session_id', '');
  end if;
  if v_session_txt is null then
    v_session_txt := nullif(current_setting('request.jwt.claim.session_id', true), '');
  end if;
  if v_session_txt is null
     or v_session_txt !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    raise insufficient_privilege using message = c_denied;
  end if;

  perform archivito_inc_cert_candidate.lock_session(v_uid, v_session_txt::uuid);

  perform 1
    from public.archive_members m
   where m.archive_id = p_archive
     and m.user_id = v_uid
     and m.role in ('owner', 'editor')
   for share;
  if not found then
    raise insufficient_privilege using message = c_denied;
  end if;

  perform 1
    from archivito_inc.gates g
   where g.archive_id = p_archive
     and g.enabled is true
   for share;
  if not found then
    raise insufficient_privilege using message = c_denied;
  end if;

  select a.key_fingerprint
    into v_fp
    from public.archives a
   where a.id = p_archive
   for share;
  if v_fp is null then
    return null;
  end if;

  select mk.recovery_code
    into v_code
    from archivito_inc_cert_candidate.managed_keys mk
   where mk.archive_id = p_archive;
  if v_code is null then
    return null;
  end if;

  if right(v_code, 8) <> left(v_fp, 8) then
    raise insufficient_privilege using message = c_denied;
  end if;

  return v_code;
end $c5_fetch$;

revoke all on function public.archivito_fetch_managed_key(uuid)
  from public, anon, authenticated, service_role, archivito_cert_executor;
grant execute on function public.archivito_fetch_managed_key(uuid) to authenticated;
