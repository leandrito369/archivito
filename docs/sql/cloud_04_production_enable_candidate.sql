-- CLOUD-04 (Fase 4A): additive production-enablement SQL candidate.
-- Apply ONLY after the verified E.5.6 stack + cloud_03_5c3b4_realtime_signal_candidate.sql
-- under the non-superuser Supabase admin role (postgres).
-- Preserves public.sync_inc_step (MD5 d010b597b7cc21cae66b9fa09d01e3d0), RLS,
-- auth.sessions FOR SHARE lock, key_fingerprint verification, private Storage
-- bucket and atomic fencing. Leaves gates/windows CLOSED by default (enabled=false).

do $c4_precheck$
declare
  step_src text;
begin
  select prosrc into strict step_src
    from pg_proc
   where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure;
  if md5(step_src) <> 'd010b597b7cc21cae66b9fa09d01e3d0' then
    raise exception 'unexpected sync_inc_step E.5.6 prosrc';
  end if;
end $c4_precheck$;

-- 1. Allow controlled admin enablement of archivito_inc.gates (default remains false).
alter table archivito_inc.gates
  drop constraint if exists inc_gate_hard_closed;

-- 2. Lift laboratory-only window/fence ceilings (15m / 24 ops / 64 MB) while
-- preserving editor_id <> owner_id (windows_check) and aligning quota with gates (256 MB).
alter table archivito_inc_cert_candidate.windows
  drop constraint if exists windows_quota_bytes_check,
  drop constraint if exists windows_max_operations_check,
  drop constraint if exists windows_check1,
  add constraint windows_quota_bytes_prod_check check (quota_bytes between 1 and 268435456),
  add constraint windows_max_operations_prod_check check (max_operations between 1 and 1000000),
  add constraint windows_bounds_prod_check check (expires_at > opened_at);

alter table archivito_inc_cert_candidate.fences
  drop constraint if exists fences_revision_check,
  drop constraint if exists fences_reserved_bytes_check,
  add constraint fences_revision_prod_check check (revision >= 1),
  add constraint fences_reserved_bytes_prod_check check (reserved_bytes between 1 and 268435456);

-- 3. Remove the 24-revision cap from wire_identity while keeping strict wire validation.
create or replace function archivito_inc_cert_candidate.wire_identity(w jsonb)
returns table(
  archive_id uuid,
  memory_id uuid,
  operation_id uuid,
  key_id text,
  revision integer,
  digest text,
  reservation bigint
)
language plpgsql security invoker set search_path = '' as $c4_wire$
declare
  c_invalid_wire constant text := 'invalid wire';
  h jsonb;
  fresh bigint;
begin
  h := w->'header';
  if w->>'format' is distinct from 'archivito-incremental-wire-v1'
     or jsonb_typeof(h->'refs') is distinct from 'array'
     or jsonb_array_length(h->'refs') not between 1 and 100
     or octet_length(w::text) > 600000
  then
    raise exception using message = c_invalid_wire;
  end if;
  archive_id := (h->>'archiveId')::uuid;
  memory_id := (h->>'memoryId')::uuid;
  operation_id := (h->>'operationId')::uuid;
  key_id := h->>'keyId';
  revision := (h->>'revision')::integer;
  if archive_id is null or memory_id is null or operation_id is null
     or key_id is null or revision is null or revision < 1
  then
    raise exception using message = c_invalid_wire;
  end if;
  if exists (
    select 1 from jsonb_array_elements(h->'refs') as r
    where (r->>'born')::bigint is null
       or (r->>'born')::bigint not between 1 and revision
       or (r->>'size')::bigint is null
       or (r->>'size')::bigint not between 17 and 36700176
  ) then
    raise exception 'invalid reference';
  end if;
  select coalesce(sum((r->>'size')::bigint), 0)
    into fresh
    from jsonb_array_elements(h->'refs') r
   where (r->>'born')::bigint = revision;
  digest := encode(sha256(convert_to(w::text, 'UTF8')), 'hex');
  reservation := octet_length(w::text) + 512 + fresh;
  return next;
end $c4_wire$;

-- 4. Allow arbitrary real memory UUIDs in guard_window (removing the 3 synthetic fixture UUIDs).
create or replace function archivito_inc_cert_candidate.guard_window(
  p_window uuid,
  p_archive uuid,
  p_actor uuid,
  p_key text,
  p_memory uuid
) returns archivito_inc_cert_candidate.windows
language plpgsql security invoker set search_path = '' as $c4_guard$
declare
  c_denied constant text := 'certification denied';
  w archivito_inc_cert_candidate.windows%rowtype;
  t timestamptz;
begin
  select * into w from archivito_inc_cert_candidate.windows where id = p_window for update;
  t := clock_timestamp();
  if not found
     or w.enabled is distinct from true
     or t < w.opened_at
     or t >= w.expires_at
     or p_archive is distinct from w.archive_id
     or p_key is distinct from w.key_id
     or p_actor is null
     or p_actor not in (w.owner_id, w.editor_id)
     or p_memory is null
  then
    raise insufficient_privilege using message = c_denied;
  end if;
  return w;
end $c4_guard$;

-- 5. Allow both owner and editor to create rev 1, allow revisions >= 1, and count only
-- active uncommitted fences toward concurrent reservation cap (cumulative archive storage
-- quota remains enforced by public.sync_inc_step against archivito_inc.gates.quota_bytes).
create or replace function archivito_inc_cert_candidate.claim(
  p_window uuid,
  p_archive uuid,
  p_actor uuid,
  p_key text,
  p_memory uuid,
  p_operation uuid,
  p_revision integer,
  p_digest text,
  p_bytes bigint
) returns archivito_inc_cert_candidate.fences
language plpgsql security invoker set search_path = '' as $c4_claim$
declare
  c_lease constant interval := interval '30 seconds';
  c_denied constant text := 'certification denied';
  w archivito_inc_cert_candidate.windows%rowtype;
  f archivito_inc_cert_candidate.fences%rowtype;
  t timestamptz;
  used bigint;
  n bigint;
begin
  w := archivito_inc_cert_candidate.guard_window(p_window, p_archive, p_actor, p_key, p_memory);
  if p_operation is null
     or p_revision is null
     or p_revision < 1
     or p_digest is null
     or p_digest !~ '^[0-9a-f]{64}$'
     or p_bytes is null
     or p_bytes not between 1 and w.quota_bytes
  then
    raise insufficient_privilege using message = c_denied;
  end if;
  select * into f
    from archivito_inc_cert_candidate.fences
   where window_id = p_window and operation_id = p_operation
   for update;
  t := clock_timestamp();
  if t >= w.expires_at then
    raise insufficient_privilege using message = 'certification expired';
  end if;
  if found then
    if f.actor is distinct from p_actor
       or f.memory_id is distinct from p_memory
       or f.revision is distinct from p_revision
       or f.wire_digest is distinct from p_digest
       or f.reserved_bytes is distinct from p_bytes
       or f.lease_until > t
    then
      raise insufficient_privilege using message = 'certification lease denied';
    end if;
    update archivito_inc_cert_candidate.fences
       set generation = generation + 1,
           token = gen_random_uuid(),
           lease_until = least(t + c_lease, w.expires_at)
     where window_id = p_window and operation_id = p_operation
     returning * into f;
  else
    select coalesce(sum(fn.reserved_bytes), 0)
      into used
      from archivito_inc_cert_candidate.fences fn
     where fn.window_id = p_window
       and fn.lease_until > t
       and not exists (
         select 1 from archivito_inc.operations op
         where op.archive_id = p_archive
           and op.operation_id = fn.operation_id
           and op.state = 'committed'
       );
    select count(*) into n
      from archivito_inc_cert_candidate.fences
     where window_id = p_window;
    if used + p_bytes > w.quota_bytes or n >= w.max_operations then
      raise insufficient_privilege using message = 'certification quota';
    end if;
    insert into archivito_inc_cert_candidate.fences values (
      p_window,
      p_operation,
      p_actor,
      p_memory,
      p_revision,
      p_digest,
      p_bytes,
      1,
      gen_random_uuid(),
      least(t + c_lease, w.expires_at)
    ) returning * into f;
  end if;
  return f;
end $c4_claim$;

-- Re-assert strict least-privilege grants (only archivito_cert_executor executes helpers).
revoke all on function
  archivito_inc_cert_candidate.wire_identity(jsonb),
  archivito_inc_cert_candidate.guard_window(uuid,uuid,uuid,text,uuid),
  archivito_inc_cert_candidate.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)
  from public, anon, authenticated, service_role;

grant execute on function
  archivito_inc_cert_candidate.wire_identity(jsonb),
  archivito_inc_cert_candidate.guard_window(uuid,uuid,uuid,text,uuid),
  archivito_inc_cert_candidate.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)
  to archivito_cert_executor;
