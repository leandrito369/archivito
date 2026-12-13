"""CLOUD-05 (ADR-0004): PostgreSQL 17 certification of managed key custody RPC.
Runs in the disposable PG17 container after test_incremental_production_enable.py
under the restricted non-superuser admin role (e56_deploy_admin).
"""
import json
from test_incremental_cert_multisession import ROOT, SC, KEY, uid, lit, run

PATCHED_STEP_MD5 = "d010b597b7cc21cae66b9fa09d01e3d0"
PERMISSION_DENIED = "permission denied"
DENIED_MSG = "managed key denied"
VALID_CODE = f"archivito1.{'A' * 43}.{KEY[:8]}"
MISMATCH_CODE = f"archivito1.{'B' * 43}.{'f' * 8}"


def call_fetch(user_id, session_id, archive_id, error=None, use_json_claims=True):
    if use_json_claims:
        claims = json.dumps({"sub": user_id, "session_id": session_id}) if session_id else json.dumps({"sub": user_id})
        claim_sql = f"""
          set local "request.jwt.claim.sub" = {lit(user_id)};
          set local "request.jwt.claims" = {lit(claims)};
        """
    else:
        claim_sql = f"""
          set local "request.jwt.claim.sub" = {lit(user_id)};
          set local "request.jwt.claim.session_id" = {lit(session_id or '')};
        """
    sql = f"""
    begin;
    set local role authenticated;
    {claim_sql}
    select coalesce(public.archivito_fetch_managed_key({lit(archive_id)}), '__NULL__');
    commit;
    """
    return run(sql, error=error)


def main():
    run(
        "begin;\nset local role e56_deploy_admin;\n"
        + (ROOT / "docs/sql/cloud_05_managed_key_custody.sql").read_text()
        + "\ncommit;"
    )

    # 1. Verify invariants: sync_inc_step untouched, RLS enabled on managed_keys, strict grants.
    invariants_ok = run(
        f"""
        select (select md5(prosrc) = {lit(PATCHED_STEP_MD5)} and not prosecdef
                from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure)
           and (select relrowsecurity from pg_class where oid = '{SC}.managed_keys'::regclass)
           and not has_table_privilege('anon', '{SC}.managed_keys', 'SELECT')
           and not has_table_privilege('authenticated', '{SC}.managed_keys', 'SELECT')
           and not has_table_privilege('service_role', '{SC}.managed_keys', 'SELECT')
           and not has_table_privilege('archivito_cert_executor', '{SC}.managed_keys', 'SELECT')
           and not has_function_privilege('anon', 'public.archivito_fetch_managed_key(uuid)', 'EXECUTE')
           and not has_function_privilege('service_role', 'public.archivito_fetch_managed_key(uuid)', 'EXECUTE')
           and has_function_privilege('authenticated', 'public.archivito_fetch_managed_key(uuid)', 'EXECUTE')
           and (select pg_get_userbyid(proowner) = 'e56_deploy_admin' and prosecdef
                and proconfig && array['search_path=""','search_path=']
                from pg_proc where oid = 'public.archivito_fetch_managed_key(uuid)'::regprocedure);
        """
    )
    assert invariants_ok == "t"

    # 2. Provision synthetic archive (open gate, owner + editor + outsider).
    archive, owner, editor, outsider = uid(), uid(), uid(), uid()
    s_owner, s_editor, s_outsider = uid(), uid(), uid()
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into public.archives values({lit(archive)}, {lit(KEY)});
        insert into public.archive_members values({lit(archive)}, {lit(owner)}, 'owner'), ({lit(archive)}, {lit(editor)}, 'editor');
        insert into archivito_inc.gates(archive_id, enabled, quota_bytes) values({lit(archive)}, true, 268435456);
        commit;
        insert into auth.sessions values
          ({lit(s_owner)}, {lit(owner)}, null),
          ({lit(s_editor)}, {lit(editor)}, null),
          ({lit(s_outsider)}, {lit(outsider)}, null);
        """
    )

    # Without a managed_keys row -> returns NULL (graceful fallback to manual entry).
    assert call_fetch(owner, s_owner, archive) == "__NULL__"

    # Register valid managed key under non-superuser admin.
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into {SC}.managed_keys(archive_id, recovery_code) values({lit(archive)}, {lit(VALID_CODE)});
        commit;
        """
    )

    # 3. Positive: owner (via JSON claims) and editor (via claim.session_id) both retrieve exact key.
    assert call_fetch(owner, s_owner, archive, use_json_claims=True) == VALID_CODE
    assert call_fetch(editor, s_editor, archive, use_json_claims=False) == VALID_CODE

    # 4. Negative checks: outsider, anon, direct table read, missing/expired session, closed gate, mismatch checksum.
    call_fetch(outsider, s_outsider, archive, error=DENIED_MSG)
    call_fetch(owner, None, archive, error=DENIED_MSG)
    run(f"set role anon; select public.archivito_fetch_managed_key({lit(archive)});", error=PERMISSION_DENIED)
    run(f"set role authenticated; select * from {SC}.managed_keys;", error=PERMISSION_DENIED)

    # Expired session immediately rejected.
    run(f"update auth.sessions set not_after = clock_timestamp() - interval '1 second' where id = {lit(s_editor)};")
    call_fetch(editor, s_editor, archive, error="certification session denied")

    # Closed gate immediately blocks key release.
    run(f"begin; set local role e56_deploy_admin; update archivito_inc.gates set enabled = false where archive_id = {lit(archive)}; commit;")
    call_fetch(owner, s_owner, archive, error=DENIED_MSG)

    # Checksum mismatch between managed_keys and archives.key_fingerprint rejected.
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        update archivito_inc.gates set enabled = true where archive_id = {lit(archive)};
        update {SC}.managed_keys set recovery_code = {lit(MISMATCH_CODE)} where archive_id = {lit(archive)};
        commit;
        """
    )
    call_fetch(owner, s_owner, archive, error=DENIED_MSG)

    print("PASS CLOUD-05 managed key custody: non-superuser install, owner/editor fetch, fallback NULL, outsider/anon/direct/expired-session/closed-gate/mismatch all denied")


if __name__ == "__main__":
    main()
