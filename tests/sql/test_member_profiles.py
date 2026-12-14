"""CLOUD-07: PostgreSQL 17 certification of encrypted cross-named member profiles.
Runs in the disposable PG17 container after test_quota_900mb.py
under the restricted non-superuser admin role (e56_deploy_admin).
"""
from test_incremental_cert_multisession import ROOT, KEY, uid, lit, run

PATCHED_STEP_MD5 = "d010b597b7cc21cae66b9fa09d01e3d0"
PERMISSION_DENIED = "permission denied"
RLS_VIOLATION = "row-level security policy"
VALID_NONCE = "A" * 16
VALID_CIPHER_1 = "B" * 48
VALID_CIPHER_2 = "C" * 48


def as_user(user_id, body_sql, error=None):
    sql = f"""
    begin;
    set local role authenticated;
    set local "request.jwt.claim.sub" = {lit(user_id)};
    {body_sql}
    commit;
    """
    return run(sql, error=error)


def main():
    migration_sql = (ROOT / "docs/sql/cloud_07_member_profiles.sql").read_text()
    # Apply twice to verify strict idempotency under non-superuser admin role.
    for _ in range(2):
        run("begin;\nset local role e56_deploy_admin;\n" + migration_sql + "\ncommit;")

    invariants_ok = run(
        f"""
        select (select md5(prosrc) = {lit(PATCHED_STEP_MD5)} and not prosecdef
                from pg_proc where oid = 'public.sync_inc_step(uuid,text,jsonb,uuid,text)'::regprocedure)
           and (select relrowsecurity from pg_class where oid = 'public.archive_member_profiles'::regclass)
           and not has_table_privilege('anon', 'public.archive_member_profiles', 'SELECT')
           and not has_table_privilege('anon', 'public.archive_member_profiles', 'INSERT')
           and not has_table_privilege('service_role', 'public.archive_member_profiles', 'SELECT')
           and has_table_privilege('authenticated', 'public.archive_member_profiles', 'SELECT')
           and has_table_privilege('authenticated', 'public.archive_member_profiles', 'INSERT')
           and has_table_privilege('authenticated', 'public.archive_member_profiles', 'UPDATE')
           and not has_table_privilege('authenticated', 'public.archive_member_profiles', 'DELETE');
        """
    )
    assert invariants_ok == "t"

    archive, owner, editor, outsider = uid(), uid(), uid(), uid()
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into public.archives values({lit(archive)}, {lit(KEY)});
        insert into public.archive_members values
          ({lit(archive)}, {lit(owner)}, 'owner'),
          ({lit(archive)}, {lit(editor)}, 'editor');
        commit;
        """
    )

    # 1. Cross-naming allowed: owner names editor, editor names owner.
    as_user(
        owner,
        f"""
        insert into public.archive_member_profiles
          (archive_id, target_role, updated_by_role, key_id, revision, nonce, ciphertext)
        values
          ({lit(archive)}, 'editor', 'owner', {lit(KEY)}, 1, {lit(VALID_NONCE)}, {lit(VALID_CIPHER_1)});
        """,
    )
    as_user(
        editor,
        f"""
        insert into public.archive_member_profiles
          (archive_id, target_role, updated_by_role, key_id, revision, nonce, ciphertext)
        values
          ({lit(archive)}, 'owner', 'editor', {lit(KEY)}, 1, {lit(VALID_NONCE)}, {lit(VALID_CIPHER_2)});
        """,
    )

    # Both members read both profiles; outsider sees 0 rows.
    assert as_user(owner, f"select count(*) from public.archive_member_profiles where archive_id = {lit(archive)};") == "2"
    assert as_user(editor, f"select count(*) from public.archive_member_profiles where archive_id = {lit(archive)};") == "2"
    assert as_user(outsider, f"select count(*) from public.archive_member_profiles where archive_id = {lit(archive)};") == "0"

    # 2. Cross-update allowed (revision 2).
    as_user(
        owner,
        f"""
        update public.archive_member_profiles
           set revision = 2, ciphertext = {lit(VALID_CIPHER_2)}, updated_at = now()
         where archive_id = {lit(archive)} and target_role = 'editor';
        """,
    )
    rev = as_user(
        editor,
        f"select revision from public.archive_member_profiles where archive_id = {lit(archive)} and target_role = 'editor';",
    )
    assert rev == "2"

    # 3. Self-naming / spoofing strictly blocked by CHECK + RLS.
    as_user(
        owner,
        f"""
        update public.archive_member_profiles
           set revision = 3, ciphertext = {lit(VALID_CIPHER_1)}
         where archive_id = {lit(archive)} and target_role = 'owner';
        """,
    )
    # Verify owner's attempted update on target_role='owner' modified 0 rows (still revision 1).
    owner_rev = as_user(
        owner,
        f"select revision from public.archive_member_profiles where archive_id = {lit(archive)} and target_role = 'owner';",
    )
    assert owner_rev == "1"

    other_archive = uid()
    run(
        f"""
        begin;
        set local role e56_deploy_admin;
        insert into public.archives values({lit(other_archive)}, {lit(KEY)});
        insert into public.archive_members values
          ({lit(other_archive)}, {lit(owner)}, 'owner'),
          ({lit(other_archive)}, {lit(editor)}, 'editor');
        commit;
        """
    )
    # Owner cannot spoof updated_by_role='editor' to insert own profile.
    as_user(
        owner,
        f"""
        insert into public.archive_member_profiles
          (archive_id, target_role, updated_by_role, key_id, revision, nonce, ciphertext)
        values
          ({lit(other_archive)}, 'owner', 'editor', {lit(KEY)}, 1, {lit(VALID_NONCE)}, {lit(VALID_CIPHER_1)});
        """,
        error=RLS_VIOLATION,
    )
    # Editor cannot spoof updated_by_role='owner' to insert own profile.
    as_user(
        editor,
        f"""
        insert into public.archive_member_profiles
          (archive_id, target_role, updated_by_role, key_id, revision, nonce, ciphertext)
        values
          ({lit(other_archive)}, 'editor', 'owner', {lit(KEY)}, 1, {lit(VALID_NONCE)}, {lit(VALID_CIPHER_1)});
        """,
        error=RLS_VIOLATION,
    )
    # Outsider cannot insert either role.
    as_user(
        outsider,
        f"""
        insert into public.archive_member_profiles
          (archive_id, target_role, updated_by_role, key_id, revision, nonce, ciphertext)
        values
          ({lit(other_archive)}, 'editor', 'owner', {lit(KEY)}, 1, {lit(VALID_NONCE)}, {lit(VALID_CIPHER_1)});
        """,
        error=RLS_VIOLATION,
    )
    # Anon and DELETE denied by privileges.
    run("set role anon; select * from public.archive_member_profiles;", error=PERMISSION_DENIED)
    as_user(owner, f"delete from public.archive_member_profiles where archive_id = {lit(archive)};", error=PERMISSION_DENIED)

    print("PASS CLOUD-07 member profiles: idempotent non-superuser install, cross-naming RLS, zero spoofing/outsider/anon/delete")


if __name__ == "__main__":
    main()

