"""CLOUD-04 (Fase 4A): PostgreSQL 17 certification of additive production-enablement SQL.
Runs in the same disposable PG17 container after test_incremental_realtime_signal.py
under the restricted non-superuser admin role (e56_deploy_admin).
"""
import json
from test_incremental_cert_multisession import ROOT, SC, KEY, HASH, uid, lit, run
from test_incremental_realtime_signal import api, query_as_authenticated

PATCHED_STEP_MD5 = "d010b597b7cc21cae66b9fa09d01e3d0"
BUCKET_NAME = "archivito-inc-private"
WIRE_FORMAT = "archivito-incremental-wire-v1"
PERMISSION_DENIED = "permission denied"


def build_wire(archive_id, memory_id, asset_id, revision=1, base=None):
    operation_id = uid()
    ref = {
        "id": asset_id,
        "born": 1,
        "size": 32,
        "nonce": "A" * 16,
        "cipherSha256": HASH,
    }
    path = f"{archive_id}/{memory_id}/{asset_id}/0"
    uploads = (
        [{"id": asset_id, "chunks": [{"index": 0, "path": path, "size": 32, "sha256": HASH}]}]
        if revision == 1
        else []
    )
    return {
        "format": WIRE_FORMAT,
        "header": {
            "archiveId": archive_id,
            "memoryId": memory_id,
            "operationId": operation_id,
            "keyId": KEY,
            "revision": revision,
            "refs": [ref],
            "metadata": "synthetic-prod",
        },
        "base": base,
        "uploads": uploads,
    }


def commit_revision(actor, session, archive, w, asset_id, upload_new=True):
    claimed = json.loads(run(api(actor, session, "claim", archive, p_wire=w)))
    assert claimed["result"]["state"] == "staging"
    fence = {"p_generation": claimed["generation"], "p_token": claimed["token"]}
    if upload_new:
        path = w["uploads"][0]["chunks"][0]["path"]
        run(f"insert into storage.objects values({lit(BUCKET_NAME)},{lit(path)},'{{\"size\":32}}');")
        att = json.loads(run(api(actor, session, "attest", archive, p_wire=w, p_asset=asset_id, p_hash=HASH, **fence)))
        assert att["state"] == "verified"
    committed = json.loads(run(api(actor, session, "commit", archive, p_wire=w, **fence)))
    assert committed["state"] == "synced"
    return w["header"]["operationId"]


def install_realtime_and_production_sql():
    run(
        "begin;\nset local role e56_deploy_admin;\n"
        + (ROOT / "docs/sql/cloud_03_5c3b4_realtime_signal_candidate.sql").read_text()
        + "\n"
        + (ROOT / "docs/sql/cloud_04_production_enable_candidate.sql").read_text()
        + "\ncommit;"
    )


def verify_invariants_and_acls():
    ok = run(
        f"""
        select (select md5(prosrc) = {lit(PATCHED_STEP_MD5)} and not prosecdef
                from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure)
           and not has_function_privilege('anon', '{SC}.guard_window(uuid,uuid,uuid,text,uuid)', 'EXECUTE')
           and not has_function_privilege('authenticated', '{SC}.guard_window(uuid,uuid,uuid,text,uuid)', 'EXECUTE')
           and not has_function_privilege('service_role', '{SC}.guard_window(uuid,uuid,uuid,text,uuid)', 'EXECUTE')
           and not has_function_privilege('service_role', '{SC}.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)', 'EXECUTE')
           and not has_function_privilege('service_role', '{SC}.wire_identity(jsonb)', 'EXECUTE')
           and has_function_privilege('archivito_cert_executor', '{SC}.guard_window(uuid,uuid,uuid,text,uuid)', 'EXECUTE')
           and has_function_privilege('archivito_cert_executor', '{SC}.claim(uuid,uuid,uuid,text,uuid,uuid,integer,text,bigint)', 'EXECUTE')
           and has_function_privilege('archivito_cert_executor', '{SC}.wire_identity(jsonb)', 'EXECUTE');
        """
    )
    assert ok == "t"


def provision_closed_archive():
    archive, owner, editor, outsider = uid(), uid(), uid(), uid()
    win_id = uid()
    s_owner, s_editor, s_outsider = uid(), uid(), uid()
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into public.archives values({lit(archive)},{lit(KEY)});
        insert into public.archive_members values({lit(archive)},{lit(owner)},'owner'),({lit(archive)},{lit(editor)},'editor');
        insert into archivito_inc.gates(archive_id,enabled,quota_bytes) values({lit(archive)},false,268435456);
        insert into {SC}.windows values(
          {lit(win_id)},{lit(archive)},{lit(owner)},{lit(editor)},{lit(KEY)},
          clock_timestamp() - interval '1 minute',
          clock_timestamp() + interval '365 days',
          false,268435456,100000
        );
        commit;
        insert into auth.sessions values
          ({lit(s_owner)},{lit(owner)},null),
          ({lit(s_editor)},{lit(editor)},null),
          ({lit(s_outsider)},{lit(outsider)},null);
        """
    )
    return {
        "archive": archive,
        "owner": owner,
        "editor": editor,
        "outsider": outsider,
        "win_id": win_id,
        "s_owner": s_owner,
        "s_editor": s_editor,
        "s_outsider": s_outsider,
    }


def main():
    install_realtime_and_production_sql()
    verify_invariants_and_acls()
    ctx = provision_closed_archive()
    archive = ctx["archive"]
    owner, editor, outsider = ctx["owner"], ctx["editor"], ctx["outsider"]
    s_owner, s_editor, s_outsider = ctx["s_owner"], ctx["s_editor"], ctx["s_outsider"]

    # 0. Invariant check: editor_id <> owner_id constraint must still be enforced.
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into {SC}.windows values(
          {lit(uid())},{lit(uid())},{lit(owner)},{lit(owner)},{lit(KEY)},
          clock_timestamp(), clock_timestamp() + interval '1 day',
          false, 268435456, 1000
        );
        commit;
        """,
        error="windows_check",
    )

    # 1. Fail-closed while window/gate are disabled (default after installing SQL).
    mem_editor = uid()
    asset_editor = uid()
    w_ed_1 = build_wire(archive, mem_editor, asset_editor, revision=1)
    run(api(editor, s_editor, "heads", archive), error="certification denied")
    run(api(editor, s_editor, "claim", archive, p_wire=w_ed_1), error="certification denied")

    # Enable ONLY window while gate remains false -> still fail-closed!
    run(f"begin; set local role e56_deploy_admin; update {SC}.windows set enabled = true where archive_id = {lit(archive)}; commit;")
    run(api(editor, s_editor, "heads", archive), error="disabled")
    run(api(editor, s_editor, "claim", archive, p_wire=w_ed_1), error="disabled")

    # 2. Controlled admin activation of gate (long-lived window + 256 MB quota).
    run(f"begin; set local role e56_deploy_admin; update archivito_inc.gates set enabled = true where archive_id = {lit(archive)}; commit;")

    # 3. Positive: editor creates rev 1 with an arbitrary UUID (NOT in legacy 3-UUID lab list).
    op_ed_1 = commit_revision(editor, s_editor, archive, w_ed_1, asset_editor, upload_new=True)

    # 4. Positive: owner creates another arbitrary UUID memory and editor revises it to rev 2.
    mem_owner = uid()
    asset_owner = uid()
    w_ow_1 = build_wire(archive, mem_owner, asset_owner, revision=1)
    op_ow_1 = commit_revision(owner, s_owner, archive, w_ow_1, asset_owner, upload_new=True)
    w_ow_2 = build_wire(archive, mem_owner, asset_owner, revision=2, base={"revision": 1, "operationId": op_ow_1})
    op_ow_2 = commit_revision(editor, s_editor, archive, w_ow_2, asset_owner, upload_new=False)

    # 5. Heads discovery & opaque Realtime signals visible to both owner & editor, empty for outsider.
    heads_res = json.loads(run(api(owner, s_owner, "heads", archive)))
    assert heads_res["quotaLimitBytes"] == 268435456
    head_map = {h["memoryId"]: (h["operationId"], h["revision"]) for h in heads_res["heads"]}
    assert head_map == {mem_editor: (op_ed_1, 1), mem_owner: (op_ow_2, 2)}

    sig_owner = json.loads(query_as_authenticated(owner, archive))
    sig_editor = json.loads(query_as_authenticated(editor, archive))
    sig_outsider = json.loads(query_as_authenticated(outsider, archive))
    assert len(sig_owner) == 2
    assert sig_owner == sig_editor
    assert sig_outsider == []

    # 6. Revisions > 24 accepted by wire_identity (no 24-revision lab ceiling).
    w_rev25 = build_wire(archive, mem_owner, asset_owner, revision=25, base={"revision": 24, "operationId": uid()})
    rev_out = run(f"set role archivito_cert_executor; select revision from {SC}.wire_identity({lit(w_rev25)}::jsonb);")
    assert rev_out == "25"

    # 7. Negative security checks: outsider, anon, authenticated, expired/revoked session, wrong key.
    run(api(outsider, s_outsider, "heads", archive), error="certification denied")
    run(api(outsider, s_outsider, "claim", archive, p_wire=build_wire(archive, uid(), uid())), error="certification denied")
    run("set role anon; select * from public.archive_sync_signals;", error=PERMISSION_DENIED)
    run(
        f"set role authenticated; select public.sync_inc_cert_http({lit(owner)},{lit(s_owner)},'heads',{lit(archive)});",
        error=PERMISSION_DENIED,
    )
    run(
        f"set role authenticated; insert into public.archive_sync_signals(archive_id,memory_id,operation_id,revision) values({lit(archive)},{lit(uid())},{lit(uid())},1);",
        error=PERMISSION_DENIED,
    )

    # Expired session immediately rejected by lock_session.
    run(f"update auth.sessions set not_after = clock_timestamp() - interval '1 second' where id = {lit(s_editor)};")
    run(api(editor, s_editor, "heads", archive), error="certification session denied")

    # Wrong key_fingerprint rejected on claim.
    w_bad_key = build_wire(archive, uid(), uid(), revision=1)
    w_bad_key["header"]["keyId"] = "f" * 64
    run(api(owner, s_owner, "claim", archive, p_wire=w_bad_key), error="certification denied")

    # 8. Kill-switch: closing archivito_inc.gates immediately blocks traffic again.
    run(f"begin; set local role e56_deploy_admin; update archivito_inc.gates set enabled = false where archive_id = {lit(archive)}; commit;")
    run(api(owner, s_owner, "heads", archive), error="disabled")
    run(api(owner, s_owner, "claim", archive, p_wire=build_wire(archive, uid(), uid())), error="disabled")

    print("PASS CLOUD-04 Fase 4A production SQL: non-superuser install, fail-closed default, arbitrary UUIDs owner+editor, rev>24, RLS/session/outsider deny, kill-switch verified")


if __name__ == "__main__":
    main()
