"""CLOUD-06 (Option A): PostgreSQL 17 certification of 900 MB quota ceiling and 120 s fence lease.
Runs in the disposable PG17 container after test_managed_key_custody.py
under the restricted non-superuser admin role (e56_deploy_admin).
"""
import json
from test_incremental_cert_multisession import ROOT, SC, KEY, uid, lit, run
from test_incremental_production_enable import build_wire

PATCHED_STEP_MD5 = "d010b597b7cc21cae66b9fa09d01e3d0"
QUOTA_900MB = 943718400
QUOTA_OVER = QUOTA_900MB + 1


def main():
    run(
        "begin;\nset local role e56_deploy_admin;\n"
        + (ROOT / "docs/sql/cloud_06_quota_900mb_and_lease.sql").read_text()
        + "\ncommit;"
    )

    # 1. Verify invariants: sync_inc_step MD5 intact and strict least-privilege grants preserved.
    invariants_ok = run(
        f"""
        select (select md5(prosrc) = {lit(PATCHED_STEP_MD5)} and not prosecdef
                from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure)
           and not has_function_privilege('service_role', '{SC}.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)', 'EXECUTE')
           and not has_function_privilege('authenticated', '{SC}.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)', 'EXECUTE')
           and has_function_privilege('archivito_cert_executor', '{SC}.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)', 'EXECUTE')
           and not has_function_privilege('service_role', '{SC}.assert_fence(uuid,uuid,uuid,text,uuid,uuid,bigint,uuid,text,boolean)', 'EXECUTE')
           and has_function_privilege('archivito_cert_executor', '{SC}.assert_fence(uuid,uuid,uuid,text,uuid,uuid,bigint,uuid,text,boolean)', 'EXECUTE');
        """
    )
    assert invariants_ok == "t"

    # 2. Provision synthetic archive at 900 MB quota and verify > 900 MB is rejected by CHECK.
    archive, owner, editor, win = uid(), uid(), uid(), uid()
    s_editor = uid()
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into public.archives values({lit(archive)}, {lit(KEY)});
        insert into public.archive_members values({lit(archive)}, {lit(owner)}, 'owner'), ({lit(archive)}, {lit(editor)}, 'editor');
        insert into archivito_inc.gates(archive_id, enabled, quota_bytes) values({lit(archive)}, true, {QUOTA_900MB});
        insert into {SC}.windows(id, archive_id, owner_id, editor_id, key_id, opened_at, expires_at, enabled, quota_bytes, max_operations)
        values({lit(win)}, {lit(archive)}, {lit(owner)}, {lit(editor)}, {lit(KEY)}, now() - interval '1 minute', now() + interval '1 day', true, {QUOTA_900MB}, 100000);
        commit;
        insert into auth.sessions values({lit(s_editor)}, {lit(editor)}, null);
        """
    )

    # Exceeding 900 MB ceiling on gates or windows must fail CHECK constraint.
    run(
        f"begin; set local role e56_deploy_admin; update archivito_inc.gates set quota_bytes = {QUOTA_OVER} where archive_id = {lit(archive)}; commit;",
        error="gates_quota_bytes_prod_check",
    )
    run(
        f"begin; set local role e56_deploy_admin; update {SC}.windows set quota_bytes = {QUOTA_OVER} where id = {lit(win)}; commit;",
        error="windows_quota_bytes_prod_check",
    )

    # 3. heads() reports quotaLimitBytes = 943718400 (900 MB).
    heads_res = json.loads(
        run(
            f"set role service_role; select public.sync_inc_cert_http({lit(editor)}, {lit(s_editor)}, 'heads', {lit(archive)})::text;"
        )
    )
    assert heads_res["quotaLimitBytes"] == QUOTA_900MB

    # 4. Editor claim() acquires a ~120 second lease (> 60 s) and can reclaim after expiry.
    mem, asset = uid(), uid()
    wire = build_wire(archive, mem, asset)
    op = wire["header"]["operationId"]
    claimed = json.loads(
        run(
            f"set role service_role; select public.sync_inc_cert_http({lit(editor)}, {lit(s_editor)}, 'claim', {lit(archive)}, {lit(json.dumps(wire))}::jsonb)::text;"
        )
    )
    assert claimed["generation"] == 1
    assert claimed["result"]["state"] == "staging"

    lease_seconds = float(
        run(
            f"select extract(epoch from (lease_until - clock_timestamp()))::text from {SC}.fences where window_id = {lit(win)} and operation_id = {lit(op)};"
        )
    )
    assert 60.0 < lease_seconds <= 125.0, f"expected ~120s lease, got {lease_seconds}"

    # Simulate abandoned mobile upload (expired lease) -> editor reclaims same operationId at generation 2.
    run(
        f"update {SC}.fences set lease_until = clock_timestamp() - interval '1 second' where window_id = {lit(win)} and operation_id = {lit(op)};"
    )
    reclaimed = json.loads(
        run(
            f"set role service_role; select public.sync_inc_cert_http({lit(editor)}, {lit(s_editor)}, 'claim', {lit(archive)}, {lit(json.dumps(wire))}::jsonb)::text;"
        )
    )
    assert reclaimed["generation"] == 2
    assert reclaimed["result"]["state"] == "staging"
    print("CLOUD-06 900MB quota & 120s lease certification PASSED")


if __name__ == "__main__":
    main()
