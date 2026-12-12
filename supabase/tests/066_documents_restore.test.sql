begin;
set search_path = public, extensions;
select plan(17);

-- Seeded users: 101 super_admin, 102 ketua_rw, 106 bendahara, 107 sekretaris, 111 warga.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_fin uuid;
  v_other uuid;
begin
  select id into v_fin from public.document_folders where estate_id = v_estate and system_code = 'finance_reports';
  select id into v_other from public.document_folders where estate_id = v_estate and system_code = 'other';
  insert into public.documents (id, estate_id, folder_id, title, access_level, access_roles, file_path, mime_type, size_bytes, archived_at)
  values
    ('a6600000-0000-4000-8000-000000000001', v_estate, v_other, 'Arsip Umum', 'residents', '{}', v_estate || '/a/1.pdf', 'application/pdf', 100, now()),
    ('a6600000-0000-4000-8000-000000000002', v_estate, v_other, 'Arsip Pengurus', 'board', '{}', v_estate || '/a/2.pdf', 'application/pdf', 100, now()),
    ('a6600000-0000-4000-8000-000000000003', v_estate, v_other, 'Arsip Rahasia Bendahara', 'restricted', array['bendahara']::public.app_role[], v_estate || '/a/3.pdf', 'application/pdf', 100, now()),
    ('a6600000-0000-4000-8000-000000000004', v_estate, v_fin, 'Arsip Laporan Kas', 'board', '{}', v_estate || '/a/4.pdf', 'application/pdf', 100, now()),
    ('a6600000-0000-4000-8000-000000000005', v_estate, v_other, 'Dokumen Aktif', 'residents', '{}', v_estate || '/a/5.pdf', 'application/pdf', 100, null);
  insert into public.estates (id, name, slug, short_code)
  values ('a6600000-0000-4000-8000-0000000000e2', 'Estate Arsip Lain', 'archive-other', 'ARCB');
  insert into public.document_folders (id, estate_id, name, default_access)
  values ('a6600000-0000-4000-8000-0000000000f2', 'a6600000-0000-4000-8000-0000000000e2', 'Folder Lain', 'board');
  insert into public.documents (id, estate_id, folder_id, title, access_level, access_roles, file_path, mime_type, size_bytes, archived_at)
  values ('a6600000-0000-4000-8000-000000000006', 'a6600000-0000-4000-8000-0000000000e2', 'a6600000-0000-4000-8000-0000000000f2',
    'Arsip Estate Lain', 'residents', '{}', 'x/6.pdf', 'application/pdf', 100, now());
end $$;

select ok(has_function_privilege('authenticated', 'public.restore_document(uuid)', 'execute'), 'authenticated can call restore_document');
select ok(not has_function_privilege('anon', 'public.restore_document(uuid)', 'execute'), 'anon cannot call restore_document');
select ok(not has_function_privilege('anon', 'public.list_archived_documents(uuid, integer)', 'execute'), 'anon cannot list archived documents');

-- A resident can neither list nor restore, and MFA is required for staff.
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal2');
select is((select count(*)::int from public.list_archived_documents()), 0, 'a resident sees no archived documents');
select throws_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000001')$$, '42501', 'common.forbidden',
  'a resident cannot restore a document');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal1');
select throws_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000001')$$, '42501', 'auth.mfa_required',
  'restoring needs MFA');
select throws_ok($$select * from public.list_archived_documents()$$, '42501', 'auth.mfa_required', 'listing the archive needs MFA');

-- The secretary lists every archived document in her estate that she can read, and none from another estate.
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select is((select count(*)::int from public.list_archived_documents()), 3,
  'the secretary sees archived public, board and finance documents but not the treasurer-only or foreign one');
select is((select count(*)::int from public.list_archived_documents() where id = 'a6600000-0000-4000-8000-000000000006'), 0,
  'archived documents of another estate are never listed');
select throws_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000003')$$, 'P0001', 'documents.errors.not_found',
  'a restricted document outside the caller roles looks missing');
select throws_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000005')$$, 'P0001', 'documents.errors.not_found',
  'an active document cannot be "restored"');
select throws_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000006')$$, 'P0001', 'documents.errors.not_found',
  'a document of another estate cannot be restored');
select lives_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000001')$$, 'the secretary restores an archived document');
select is((select count(*)::int from public.documents where id = 'a6600000-0000-4000-8000-000000000001' and archived_at is null), 1,
  'the restored document is visible in the repository again');

-- The treasurer may only restore inside the finance folder.
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select throws_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000002')$$, '42501', 'common.forbidden',
  'the treasurer cannot restore outside the finance folder');
select lives_ok($$select public.restore_document('a6600000-0000-4000-8000-000000000004')$$, 'the treasurer restores a finance report');

-- Audit trail.
select tests.clear_auth();
select is((select count(*)::int from public.audit_logs where action = 'rpc:restore_document' and table_name = 'documents'
  and record_id in ('a6600000-0000-4000-8000-000000000001', 'a6600000-0000-4000-8000-000000000004')), 2,
  'restores are written to audit_logs');

select * from finish();
rollback;
