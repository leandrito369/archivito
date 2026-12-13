-- CLOUD-06 (Option A): additive quota expansion (256 MB -> 900 MB for Supabase Free)
-- and mobile-resilient fencing lease (30 s -> 120 s).
-- Apply ONLY after E.5.6 + cloud_03_5c3b4_realtime_signal_candidate.sql +
-- cloud_04_production_enable_candidate.sql under the non-superuser Supabase admin role.
-- Preserves public.sync_inc_step (MD5 d010b597b7cc21cae66b9fa09d01e3d0), RLS,
-- auth.sessions FOR SHARE lock, archive_members and private Storage boundaries.

do $c6_precheck$
declare
  step_src text;
begin
  select prosrc into strict step_src
    from pg_proc
   where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure;
  if md5(step_src) <> 'd010b597b7cc21cae66b9fa09d01e3d0' then
    raise exception 'unexpected sync_inc_step E.5.6 prosrc';
  end if;
end $c6_precheck$;

-- 1. Lift archive quota ceiling from 256 MB (268435456) to 900 MB (943718400)
--    leaving safety headroom inside Supabase Free 1 GB Storage.
alter table archivito_inc.gates
  drop constraint if exists gates_quota_bytes_check,
  drop constraint if exists gates_quota_bytes_prod_check,
  add constraint gates_quota_bytes_prod_check check (quota_bytes between 1 and 943718400);

alter table archivito_inc_cert_candidate.windows
  drop constraint if exists windows_quota_bytes_check,
  drop constraint if exists windows_quota_bytes_prod_check,
  add constraint windows_quota_bytes_prod_check check (quota_bytes between 1 and 943718400);

alter table archivito_inc_cert_candidate.fences
  drop constraint if exists fences_reserved_bytes_check,
  drop constraint if exists fences_reserved_bytes_prod_check,
  add constraint fences_reserved_bytes_prod_check check (reserved_bytes between 1 and 943718400);

-- 2. Extend fencing lease from 30 seconds to 120 seconds in claim() and assert_fence()
--    so multi-megabyte mobile cellular uploads do not expire mid-chunk.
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
language plpgsql security invoker set search_path = '' as $c6_claim$
declare
  c_lease constant interval := interval '120 seconds';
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
end $c6_claim$;

create or replace function archivito_inc_cert_candidate.assert_fence(
  p_window uuid,
  p_archive uuid,
  p_actor uuid,
  p_key text,
  p_memory uuid,
  p_operation uuid,
  p_generation bigint,
  p_token uuid,
  p_digest text,
  p_renew boolean default false
) returns void
language plpgsql security invoker set search_path = '' as $c6_assert$
declare
  c_lease constant interval := interval '120 seconds';
  w archivito_inc_cert_candidate.windows%rowtype;
  f archivito_inc_cert_candidate.fences%rowtype;
  t timestamptz;
begin
  w := archivito_inc_cert_candidate.guard_window(p_window, p_archive, p_actor, p_key, p_memory);
  select * into f
    from archivito_inc_cert_candidate.fences
   where window_id = p_window and operation_id = p_operation
   for update;
  t := clock_timestamp();
  if not found
     or t >= w.expires_at
     or t >= f.lease_until
     or p_actor is distinct from f.actor
     or p_memory is distinct from f.memory_id
     or p_generation is distinct from f.generation
     or p_token is distinct from f.token
     or p_digest is distinct from f.wire_digest
  then
    raise insufficient_privilege using message = 'certification fence denied';
  end if;
  if p_renew is true then
    update archivito_inc_cert_candidate.fences
       set lease_until = least(t + c_lease, w.expires_at)
     where window_id = p_window and operation_id = p_operation;
  end if;
end $c6_assert$;

revoke all on function
  archivito_inc_cert_candidate.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint),
  archivito_inc_cert_candidate.assert_fence(uuid,uuid,uuid,text,uuid,uuid,bigint,uuid,text,boolean)
  from public, anon, authenticated, service_role;

grant execute on function
  archivito_inc_cert_candidate.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint),
  archivito_inc_cert_candidate.assert_fence(uuid,uuid,uuid,text,uuid,uuid,bigint,uuid,text,boolean)
  to archivito_cert_executor;
