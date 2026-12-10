"""CLOUD-03 (Fase 1 · PR 2): additive opaque Realtime signal table, trigger and RLS.
Runs in the same disposable PostgreSQL 17 container after test_incremental_cert_acl.py.
"""
import json
from test_incremental_cert_multisession import ROOT, KEY, MEMORY, HASH, fixture, wire, uid, lit, run


def api(actor, session, action, archive, **args):
    p = dict(p_actor=actor, p_session=session, p_action=action, p_archive=archive, **args)
    a = ", ".join(
        k + "=>" + (str(v) if isinstance(v, int) else lit(v) + ("::jsonb" if k == "p_wire" else ""))
        for k, v in p.items()
    )
    return "set role service_role; select public.sync_inc_cert_http(" + a + ");"


def query_as_authenticated(user_id, archive_id):
    return run(
        f"""
        begin;
        set local role authenticated;
        set local "request.jwt.claim.sub" = {lit(user_id)};
        select coalesce(jsonb_agg(jsonb_build_object(
          'archiveId', s.archive_id,
          'memoryId', s.memory_id,
          'operationId', s.operation_id,
          'revision', s.revision
        ) order by s.memory_id), '[]'::jsonb)::text
        from public.archive_sync_signals s
        where s.archive_id = {lit(archive_id)};
        commit;
        """
    )


def main():
    # Minimal Supabase-compatible auth.uid() and supabase_realtime publication in disposable PG17.
    run(
        """
        create or replace function auth.uid() returns uuid
        language sql stable as $$
          select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
        $$;
        grant usage on schema auth to authenticated;
        grant execute on function auth.uid() to authenticated;
        -- Mirror archivito_bootstrap_readonly_snapshot.sql RLS policy on archive_members.
        grant select on public.archive_members to authenticated;
        do $$ begin
          if not exists (
            select 1 from pg_policies
            where schemaname = 'public' and tablename = 'archive_members' and policyname = 'archive_members_read_self'
          ) then
            create policy archive_members_read_self on public.archive_members
              for select to authenticated using (user_id = (select auth.uid()));
          end if;
        end $$;
        do $$ begin
          if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
            create publication supabase_realtime;
          end if;
        end $$;
        alter publication supabase_realtime owner to e56_deploy_admin;
        """
    )

    # Deploy additive Realtime signal SQL under the restricted non-superuser admin role.
    run(
        "begin;\nset local role e56_deploy_admin;\n"
        + (ROOT / "docs/sql/cloud_03_5c3b4_realtime_signal_candidate.sql").read_text()
        + "\ncommit;"
    )

    # Verify invariants: sync_inc_step untouched, strict RLS/ACL, publication registered.
    assert (
        run(
            """
            select (select md5(prosrc) = 'd010b597b7cc21cae66b9fa09d01e3d0' and not prosecdef
                    from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure)
               and (select relrowsecurity from pg_class where oid = 'public.archive_sync_signals'::regclass)
               and has_table_privilege('authenticated', 'public.archive_sync_signals', 'SELECT')
               and not has_table_privilege('authenticated', 'public.archive_sync_signals', 'INSERT')
               and not has_table_privilege('authenticated', 'public.archive_sync_signals', 'UPDATE')
               and not has_table_privilege('authenticated', 'public.archive_sync_signals', 'DELETE')
               and not has_table_privilege('anon', 'public.archive_sync_signals', 'SELECT')
               and not has_function_privilege('public', 'archivito_inc_cert_candidate.publish_sync_signal()', 'EXECUTE')
               and not has_function_privilege('authenticated', 'archivito_inc_cert_candidate.publish_sync_signal()', 'EXECUTE')
               and not has_function_privilege('anon', 'archivito_inc_cert_candidate.publish_sync_signal()', 'EXECUTE')
               and not has_function_privilege('service_role', 'archivito_inc_cert_candidate.publish_sync_signal()', 'EXECUTE')
               and (select pg_get_userbyid(proowner) = 'e56_deploy_admin' and prosecdef
                    and proconfig && array['search_path=""','search_path=']
                    from pg_proc where oid = 'archivito_inc_cert_candidate.publish_sync_signal()'::regprocedure)
               and exists (
                    select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime'
                      and schemaname = 'public'
                      and tablename = 'archive_sync_signals'
               );
            """
        )
        == "t"
    )

    # Commit rev 1 via guarded HTTP RPC and verify atomic trigger upsert + RLS isolation.
    x = fixture()
    w1 = wire(x)
    a, b, archive = x["a"], x["b"], x["archive"]
    sa, sb, sc, outsider = uid(), uid(), uid(), uid()
    run(
        f"insert into auth.sessions values({lit(sa)},{lit(a)},null),({lit(sb)},{lit(b)},null),({lit(sc)},{lit(outsider)},null);"
    )
    claim1 = json.loads(run(api(a, sa, "claim", archive, p_wire=w1)))
    assert claim1["result"]["state"] == "staging"
    token1 = dict(p_generation=claim1["generation"], p_token=claim1["token"])
    path1 = w1["uploads"][0]["chunks"][0]["path"]
    run(f"insert into storage.objects values('archivito-inc-private',{lit(path1)},'{{\"size\":32}}');")
    att1 = json.loads(run(api(a, sa, "attest", archive, p_wire=w1, p_asset=x["asset"], p_hash=HASH, **token1)))
    assert att1["state"] == "verified"
    com1 = json.loads(run(api(a, sa, "commit", archive, p_wire=w1, **token1)))
    assert com1["state"] == "synced"
    op1 = w1["header"]["operationId"]

    expected_rev1 = [{"archiveId": archive, "memoryId": MEMORY, "operationId": op1, "revision": 1}]
    assert json.loads(query_as_authenticated(a, archive)) == expected_rev1
    assert json.loads(query_as_authenticated(b, archive)) == expected_rev1
    assert json.loads(query_as_authenticated(outsider, archive)) == []

    # Anon cannot read; authenticated member cannot forge/mutate signals directly.
    run("set role anon; select * from public.archive_sync_signals;", error="permission denied")
    run(
        f"set role authenticated; insert into public.archive_sync_signals(archive_id,memory_id,operation_id,revision) values({lit(archive)},{lit(uid())},{lit(uid())},1);",
        error="permission denied",
    )

    # Commit metadata-only rev 2 (reusing inherited asset) and verify atomic upsert to revision 2.
    w2 = wire(x, revision=2, base={"revision": 1, "operationId": op1})
    op2 = w2["header"]["operationId"]
    claim2 = json.loads(run(api(b, sb, "claim", archive, p_wire=w2)))
    assert claim2["result"]["state"] == "staging"
    token2 = dict(p_generation=claim2["generation"], p_token=claim2["token"])
    com2 = json.loads(run(api(b, sb, "commit", archive, p_wire=w2, **token2)))
    assert com2["state"] == "synced"

    expected_rev2 = [{"archiveId": archive, "memoryId": MEMORY, "operationId": op2, "revision": 2}]
    assert json.loads(query_as_authenticated(a, archive)) == expected_rev2
    assert json.loads(query_as_authenticated(b, archive)) == expected_rev2
    assert json.loads(query_as_authenticated(outsider, archive)) == []

    # Rolled-back real rev 3 commit must not leave a phantom signal.
    w3 = wire(x, revision=3, base={"revision": 2, "operationId": op2})
    claim3 = json.loads(run(api(a, sa, "claim", archive, p_wire=w3)))
    assert claim3["result"]["state"] == "staging"
    token3 = dict(p_generation=claim3["generation"], p_token=claim3["token"])
    run(
        "begin;\n"
        + api(a, sa, "commit", archive, p_wire=w3, **token3)
        + "\nrollback;"
    )
    assert json.loads(query_as_authenticated(a, archive)) == expected_rev2

    # Clean rollback rehearsal under non-superuser admin.
    run(
        """
        begin;
        set local role e56_deploy_admin;
        drop trigger inc_heads_publish_signal on archivito_inc.heads;
        drop function archivito_inc_cert_candidate.publish_sync_signal();
        drop table public.archive_sync_signals;
        commit;
        """
    )
    assert (
        run(
            """
            select to_regclass('public.archive_sync_signals') is null
               and to_regprocedure('archivito_inc_cert_candidate.publish_sync_signal()') is null
               and (select md5(prosrc) = 'd010b597b7cc21cae66b9fa09d01e3d0'
                    from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure);
            """
        )
        == "t"
    )
    print("PASS additive opaque Realtime signal: non-superuser install, atomic trigger rev1->rev2, RLS allow A/B, deny outsider/anon/write, rollback clean")


if __name__ == "__main__":
    main()
