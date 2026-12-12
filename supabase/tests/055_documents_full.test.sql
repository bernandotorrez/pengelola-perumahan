begin;
set search_path = public, extensions;
select plan(39);

-- Seeded users (supabase/seed.sql): 101 super_admin, 102 ketua_rw, 106 bendahara, 107 sekretaris, 111 warga
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_folder_bylaws uuid;
  v_folder_fin uuid;
  v_folder_other uuid;
  v_pub uuid := gen_random_uuid();
  v_board uuid := gen_random_uuid();
  v_restr uuid := gen_random_uuid();
  v_legacy uuid := gen_random_uuid();
  v_sek text := '11111111-1111-1111-1111-111111111107';
begin
  select id into v_folder_bylaws from public.document_folders where estate_id = v_estate and system_code = 'bylaws';
  select id into v_folder_fin from public.document_folders where estate_id = v_estate and system_code = 'finance_reports';
  select id into v_folder_other from public.document_folders where estate_id = v_estate and system_code = 'other';

  insert into storage.objects (bucket_id, name, owner_id, metadata) values
    ('documents', v_estate || '/' || v_pub || '/aaaa0001.pdf', v_sek, '{"mimetype":"application/pdf","size":2048}'),
    ('documents', v_estate || '/' || v_pub || '/aaaa0002.pdf', v_sek, '{"mimetype":"application/pdf","size":4096}'),
    ('documents', v_estate || '/' || v_board || '/aaaa0003.docx', v_sek, null),
    ('documents', v_estate || '/' || v_restr || '/aaaa0004.pdf', '11111111-1111-1111-1111-111111111101', null),
    ('documents', v_estate || '/' || v_restr || '/aaaa0005.pdf', '11111111-1111-1111-1111-111111111101', null),
    ('documents', v_estate || '/' || v_legacy || '/aaaa0006.pdf', v_sek, null),
    ('documents', v_estate || '/' || v_pub || '/bad-mime.pdf', v_sek, '{"mimetype":"application/zip","size":100}'),
    ('documents', v_estate || '/' || v_pub || '/big-file.pdf', v_sek, '{"mimetype":"application/pdf","size":99999999}'),
    ('documents', v_estate || '/' || v_pub || '/other-owner.pdf', '11111111-1111-1111-1111-111111111106', null);

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.f_bylaws', v_folder_bylaws::text, true);
  perform set_config('test.f_fin', v_folder_fin::text, true);
  perform set_config('test.f_other', v_folder_other::text, true);
  perform set_config('test.pub', v_pub::text, true);
  perform set_config('test.board', v_board::text, true);
  perform set_config('test.restr', v_restr::text, true);
  perform set_config('test.legacy', v_legacy::text, true);
  perform set_config('test.p1', v_estate || '/' || v_pub || '/aaaa0001.pdf', true);
  perform set_config('test.p2', v_estate || '/' || v_pub || '/aaaa0002.pdf', true);
  perform set_config('test.p3', v_estate || '/' || v_board || '/aaaa0003.docx', true);
  perform set_config('test.p4', v_estate || '/' || v_restr || '/aaaa0004.pdf', true);
  perform set_config('test.p5', v_estate || '/' || v_restr || '/aaaa0005.pdf', true);
  perform set_config('test.p6', v_estate || '/' || v_legacy || '/aaaa0006.pdf', true);
  perform set_config('test.p_badmime', v_estate || '/' || v_pub || '/bad-mime.pdf', true);
  perform set_config('test.p_big', v_estate || '/' || v_pub || '/big-file.pdf', true);
  perform set_config('test.p_foreign', v_estate || '/' || v_pub || '/other-owner.pdf', true);
end $$;

-- 1. Default folders follow BR18.1 names
select is(
  (select count(*)::int from public.document_folders
   where estate_id = current_setting('test.estate')::uuid and parent_id is null
     and name in ('AD/ART & Peraturan','SK Pengurus','Notulen Rapat','Laporan Keuangan','Kontrak Vendor','Surat Masuk/Keluar','Formulir','Lainnya')),
  8, 'estate has the eight default folders from BR18.1');

-- 2-4. create_document gatekeeping
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.p1'), 'tata-tertib.pdf', 'application/pdf', 2048) $$,
  '42501', 'auth.mfa_required', 'resident cannot create a document (MFA gate fires first)');
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal2');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.p1'), 'tata-tertib.pdf', 'application/pdf', 2048) $$,
  '42501', 'common.forbidden', 'resident with aal2 still cannot create a document');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal1');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.p1'), 'tata-tertib.pdf', 'application/pdf', 2048) $$,
  '42501', 'auth.mfa_required', 'sekretaris needs aal2 to create a document');

-- 5-12. create_document validation
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'X', null, '{}', 'residents', '{}', null,
       current_setting('test.p1'), 'a.pdf', 'application/pdf', 2048) $$,
  'P0001', 'documents.errors.invalid_title', 'title shorter than 2 characters is rejected');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.estate') || '/' || gen_random_uuid() || '/zzz.pdf', 'a.pdf', 'application/pdf', 2048) $$,
  'P0001', 'documents.errors.invalid_file', 'file path outside the document folder is rejected');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.estate') || '/' || current_setting('test.pub') || '/never-uploaded.pdf', 'a.pdf', 'application/pdf', 2048) $$,
  'P0001', 'documents.errors.file_missing', 'file that was never uploaded is rejected');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.p_foreign'), 'a.pdf', 'application/pdf', 2048) $$,
  'P0001', 'documents.errors.file_missing', 'file uploaded by another user is rejected');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.p_badmime'), 'a.zip', 'application/pdf', 100) $$,
  'P0001', 'documents.errors.invalid_file_type', 'storage MIME type outside the allow-list is rejected even if the client claims PDF');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null, '{}', 'residents', '{}', null,
       current_setting('test.p_big'), 'a.pdf', 'application/pdf', 1) $$,
  'P0001', 'documents.errors.file_too_large', 'files above 20 MB are rejected using the storage size');
select throws_ok(
  $$ select public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, 'Tata Tertib', null,
       array['a','b','c','d','e','f','g','h','i','j','k'], 'residents', '{}', null,
       current_setting('test.p1'), 'a.pdf', 'application/pdf', 2048) $$,
  'P0001', 'documents.errors.invalid_tags', 'more than ten tags are rejected');
select throws_ok(
  $$ select public.create_document(current_setting('test.restr')::uuid, current_setting('test.f_other')::uuid, 'Rahasia', null, '{}', 'restricted', '{}', null,
       current_setting('test.p4'), 'a.pdf', 'application/pdf', 100) $$,
  'P0001', 'documents.errors.roles_required', 'terbatas needs at least one role');

-- 13-15. Create documents: public (sekretaris), board (sekretaris), restricted to bendahara (super_admin)
select is(
  public.create_document(current_setting('test.pub')::uuid, current_setting('test.f_bylaws')::uuid, ' Tata Tertib Warga 2026 ', 'Peraturan Kebersihan Lingkungan',
    array['  Peraturan ', 'PERATURAN', 'Kebersihan'], 'residents', '{}', '2026-03-10',
    current_setting('test.p1'), 'tata-tertib.pdf', 'application/pdf', 1),
  current_setting('test.pub')::uuid,
  'sekretaris creates a public document and gets its id back');
select is(
  (select array_to_string(tags, ',') || '|' || title || '|' || size_bytes::text from public.documents where id = current_setting('test.pub')::uuid),
  'peraturan,kebersihan|Tata Tertib Warga 2026|2048',
  'tags are normalised, title trimmed and size taken from storage metadata');
select public.create_document(current_setting('test.board')::uuid, current_setting('test.f_other')::uuid, 'Surat Pengantar Pengurus', null, '{}', 'board', '{}', null,
  current_setting('test.p3'), 'surat.docx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 5000);
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select public.create_document(current_setting('test.restr')::uuid, current_setting('test.f_other')::uuid, 'Berkas Rahasia Bendahara', 'Catatan audit internal', array['audit'],
  'restricted', array['bendahara']::public.app_role[], '2025-12-01',
  current_setting('test.p4'), 'rahasia.pdf', 'application/pdf', 100);
select is(
  (select count(*)::int from public.document_versions where document_id in
    (current_setting('test.pub')::uuid, current_setting('test.board')::uuid, current_setting('test.restr')::uuid) and version = 1),
  2,
  'creating a document records version 1 (restricted one is hidden from super_admin who is not in its role list)');

-- 16-20. Table visibility
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select is(
  (select count(*)::int from public.documents where id in
    (current_setting('test.pub')::uuid, current_setting('test.board')::uuid, current_setting('test.restr')::uuid)),
  1, 'resident sees only the publik_warga document');
select tests.authenticate_as('11111111-1111-1111-1111-111111111102', 'aal2');
select is(
  (select count(*)::int from public.documents where id in
    (current_setting('test.pub')::uuid, current_setting('test.board')::uuid, current_setting('test.restr')::uuid)),
  2, 'ketua_rw sees public and pengurus documents but not the terbatas one');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select is(
  (select count(*)::int from public.documents where id = current_setting('test.restr')::uuid),
  0, 'sekretaris outside the role list cannot see the terbatas document');
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select is(
  (select count(*)::int from public.documents where id = current_setting('test.restr')::uuid),
  1, 'bendahara in the role list sees the terbatas document');
select is(
  (select count(*)::int from public.document_versions where document_id = current_setting('test.restr')::uuid),
  1, 'version history of a terbatas document follows the same visibility');

-- 21-23. Management RPCs honour visibility
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select throws_ok(
  $$ select public.update_document(current_setting('test.restr')::uuid, current_setting('test.f_other')::uuid, 'Dibajak', null, '{}', 'residents', '{}', null) $$,
  'P0001', 'documents.errors.not_found', 'sekretaris cannot rewrite the access of a document it cannot see');
select throws_ok(
  $$ select public.add_document_version(current_setting('test.restr')::uuid, current_setting('test.p5'), 'application/pdf', 100) $$,
  'P0001', 'documents.errors.not_found', 'sekretaris cannot add a version to a document it cannot see');
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select throws_ok(
  $$ select public.update_document(current_setting('test.restr')::uuid, current_setting('test.f_other')::uuid, 'Dibajak', null, '{}', 'residents', '{}', null) $$,
  '42501', 'common.forbidden', 'bendahara may read a terbatas document in a non-finance folder but not manage it');

-- 24-27. Versions
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select is(
  public.add_document_version(current_setting('test.pub')::uuid, current_setting('test.p2'), 'application/pdf', 1, 'tata-tertib-v2.pdf', 'Revisi pasal 3'),
  2, 'add_document_version creates version 2');
select is(
  (select current_version::text || '|' || file_path || '|' || file_name from public.documents where id = current_setting('test.pub')::uuid),
  '2|' || current_setting('test.p2') || '|tata-tertib-v2.pdf', 'document now points at the newest file');
select is(
  (select string_agg(version::text || ':' || (file_path = current_setting('test.p1'))::text, ',' order by version)
   from public.document_versions where document_id = current_setting('test.pub')::uuid),
  '1:true,2:false', 'old version keeps its own file path');
select throws_ok(
  $$ select public.add_document_version(current_setting('test.pub')::uuid, current_setting('test.p2'), 'application/pdf', 1, null, repeat('x', 501)) $$,
  'P0001', 'documents.errors.invalid_note', 'version note longer than 500 characters is rejected');

-- 28. Legacy document (inserted without version 1) keeps its first file on the first new version
select tests.clear_auth();
insert into public.documents (id, estate_id, folder_id, title, access_level, file_path, mime_type, size_bytes)
values (current_setting('test.legacy')::uuid, current_setting('test.estate')::uuid, current_setting('test.f_other')::uuid,
  'Dokumen lama', 'residents', current_setting('test.p6'), 'application/pdf', 1000);
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select public.add_document_version(current_setting('test.legacy')::uuid, current_setting('test.p6'), 'application/pdf', 1000);
select is(
  (select count(*)::int from public.document_versions where document_id = current_setting('test.legacy')::uuid),
  2, 'version 1 of a pre-versioning document is backfilled when version 2 is added');

-- 29-33. Search
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select is(
  (select count(*)::int from public.search_documents('tertib')), 1, 'search by title word');
select is(
  (select count(*)::int from public.search_documents('KEBERSIH')), 1, 'search matches description and tag prefixes case-insensitively');
select is(
  (select count(*)::int from public.search_documents('peraturan', null, 2025)), 0, 'year filter excludes documents of other years');
select is(
  (select count(*)::int from public.search_documents('peraturan', current_setting('test.f_bylaws')::uuid, 2026)), 1, 'folder and year filters combine');
select lives_ok(
  $$ select * from public.search_documents('''; drop table public.documents; -- &|!:*') $$,
  'hostile search text is neutralised');
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select is(
  (select count(*)::int from public.search_documents('rahasia')), 1, 'bendahara finds the terbatas document by title');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select is(
  (select count(*)::int from public.search_documents('rahasia')), 0, 'search never leaks a terbatas document to other roles');

-- 34-35. Update and archive
select public.update_document(current_setting('test.board')::uuid, current_setting('test.f_other')::uuid, 'Surat Pengantar Terbuka', null, array['surat'], 'residents', '{}', '2026-04-01');
select is(
  (select access_level::text from public.documents where id = current_setting('test.board')::uuid),
  'residents', 'update_document changes the access level');
select public.archive_document(current_setting('test.board')::uuid);
select is(
  (select count(*)::int from public.documents where id = current_setting('test.board')::uuid),
  0, 'archived document disappears from the repository');

-- 36. Audit trail
select tests.clear_auth();
select is(
  (select count(*)::int from public.audit_logs
   where table_name = 'documents' and action in ('rpc:create_document','rpc:update_document','rpc:add_document_version','rpc:archive_document')
     and record_id in (current_setting('test.pub')::uuid, current_setting('test.board')::uuid)),
  5, 'document create/update/version/archive are written to audit_logs');

-- 37. Folders: sekretaris may add a root folder, duplicates are refused
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
insert into public.document_folders (estate_id, name, default_access)
values (current_setting('test.estate')::uuid, 'Arsip Kegiatan 17an', 'board');
select throws_ok(
  $$ insert into public.document_folders (estate_id, name, default_access)
     values (current_setting('test.estate')::uuid, 'arsip kegiatan 17AN', 'board') $$,
  '23505', null, 'root folder names are unique case-insensitively');

select tests.clear_auth();
select * from finish();
rollback;
