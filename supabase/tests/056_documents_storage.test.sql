begin;
set search_path = public, extensions;
select plan(21);

-- Storage policies of the documents bucket (docs/05 §6): read follows documents RLS, write is limited to document writers.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_folder uuid;
  v_pub uuid := gen_random_uuid();
  v_board uuid := gen_random_uuid();
  v_restr uuid := gen_random_uuid();
  v_archived uuid := gen_random_uuid();
  v_other_estate uuid := gen_random_uuid();
begin
  select id into v_folder from public.document_folders where estate_id = v_estate and system_code = 'other';

  insert into public.documents (id, estate_id, folder_id, title, access_level, access_roles, current_version, file_path, mime_type, size_bytes, archived_at) values
    (v_pub, v_estate, v_folder, 'Publik', 'residents', '{}', 2, v_estate || '/' || v_pub || '/v2.pdf', 'application/pdf', 10, null),
    (v_board, v_estate, v_folder, 'Pengurus', 'board', '{}', 1, v_estate || '/' || v_board || '/v1.pdf', 'application/pdf', 10, null),
    (v_restr, v_estate, v_folder, 'Terbatas', 'restricted', array['bendahara']::public.app_role[], 1, v_estate || '/' || v_restr || '/v1.pdf', 'application/pdf', 10, null),
    (v_archived, v_estate, v_folder, 'Diarsipkan', 'residents', '{}', 1, v_estate || '/' || v_archived || '/v1.pdf', 'application/pdf', 10, now());

  insert into public.document_versions (estate_id, document_id, version, file_path, mime_type, size_bytes) values
    (v_estate, v_pub, 1, v_estate || '/' || v_pub || '/v1.pdf', 'application/pdf', 10),
    (v_estate, v_pub, 2, v_estate || '/' || v_pub || '/v2.pdf', 'application/pdf', 10);

  insert into storage.objects (bucket_id, name, owner_id) values
    ('documents', v_estate || '/' || v_pub || '/v1.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_estate || '/' || v_pub || '/v2.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_estate || '/' || v_board || '/v1.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_estate || '/' || v_restr || '/v1.pdf', '11111111-1111-1111-1111-111111111101'),
    ('documents', v_estate || '/' || v_archived || '/v1.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_estate || '/' || gen_random_uuid() || '/orphan.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_other_estate || '/' || v_pub || '/v1.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_estate || '/' || gen_random_uuid() || '/orphan-own.pdf', '11111111-1111-1111-1111-111111111107'),
    ('documents', v_estate || '/' || gen_random_uuid() || '/orphan-own-2.pdf', '11111111-1111-1111-1111-111111111107');

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.pub', v_pub::text, true);
  perform set_config('test.board', v_board::text, true);
  perform set_config('test.restr', v_restr::text, true);
  perform set_config('test.archived', v_archived::text, true);
  perform set_config('test.other_estate', v_other_estate::text, true);
end $$;

-- Resident: public files only, including superseded versions; never board, terbatas, archived, orphan or foreign-estate files
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.pub') || '/%'),
  2, 'resident reads current and previous versions of a publik_warga document');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.board') || '/%'),
  0, 'resident cannot read files of a pengurus document');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.restr') || '/%'),
  0, 'resident cannot read files of a terbatas document');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.archived') || '/%'),
  0, 'archived documents are no longer readable');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like '%/orphan.pdf'),
  0, 'files without a document row are unreadable');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.other_estate') || '/%'),
  0, 'files of another estate are unreadable');

-- Board role outside the role list
select tests.authenticate_as('11111111-1111-1111-1111-111111111102', 'aal2');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.board') || '/%'),
  1, 'ketua_rw reads files of a pengurus document');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.restr') || '/%'),
  0, 'ketua_rw cannot read files of a terbatas document it is not listed for');
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.restr') || '/%'),
  0, 'even super_admin cannot read a terbatas file when its role is not listed');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.restr') || '/%'),
  0, 'sekretaris cannot read a terbatas file when its role is not listed');

-- Listed role
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/' || current_setting('test.restr') || '/%'),
  1, 'bendahara listed on the terbatas document reads its file');

-- Writes
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal2');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('documents', current_setting('test.estate') || '/' || gen_random_uuid() || '/x.pdf', auth.uid()::text) $$,
  '42501', null, 'resident cannot upload into the documents bucket');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal1');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('documents', current_setting('test.estate') || '/' || gen_random_uuid() || '/x.pdf', auth.uid()::text) $$,
  '42501', null, 'sekretaris without MFA cannot upload');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('documents', current_setting('test.estate') || '/' || gen_random_uuid() || '/x.pdf', auth.uid()::text) $$,
  'sekretaris with MFA can upload');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner_id)
     values ('documents', current_setting('test.other_estate') || '/' || gen_random_uuid() || '/x.pdf', auth.uid()::text) $$,
  '42501', null, 'upload into another estate folder is refused');

-- cash-tx attachments are not exposed through the document repository policy
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like current_setting('test.estate') || '/cash-tx/%'),
  0, 'resident cannot read cash transaction attachments in the shared bucket');

-- Cleanup of failed uploads: only the uploader, only unattached files.
-- storage.protect_delete blocks raw DELETEs unless this flag is set; RLS policies still apply.
set local storage.allow_delete_query = 'true';
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
delete from storage.objects where bucket_id = 'documents' and name like '%/orphan-own.pdf';
select tests.clear_auth();
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like '%/orphan-own.pdf'),
  1, 'another writer cannot delete a file uploaded by someone else');

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
delete from storage.objects where bucket_id = 'documents' and name like '%/orphan-own.pdf';
select tests.clear_auth();
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like '%/orphan-own.pdf'),
  0, 'uploader can delete an unattached file after a failed registration');

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
delete from storage.objects where bucket_id = 'documents' and name = current_setting('test.estate') || '/' || current_setting('test.pub') || '/v1.pdf';
select tests.clear_auth();
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name = current_setting('test.estate') || '/' || current_setting('test.pub') || '/v1.pdf'),
  1, 'a file that is still used by a document version cannot be deleted');

-- A file of a terbatas document stays protected even for its uploader, who cannot see the document row
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
delete from storage.objects where bucket_id = 'documents' and name = current_setting('test.estate') || '/' || current_setting('test.restr') || '/v1.pdf';
select tests.clear_auth();
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name = current_setting('test.estate') || '/' || current_setting('test.restr') || '/v1.pdf'),
  1, 'uploader cannot delete a file attached to a hidden terbatas document');

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal1');
delete from storage.objects where bucket_id = 'documents' and name like '%/orphan-own-2.pdf';
select tests.clear_auth();
select is(
  (select count(*)::int from storage.objects where bucket_id = 'documents' and name like '%/orphan-own-2.pdf'),
  1, 'deleting without MFA is refused');

select * from finish();
rollback;
