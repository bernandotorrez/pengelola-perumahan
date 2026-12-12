-- Migration 020300: Uploaders can see their own unattached repository files (T4.05)
-- Storage DELETE (documents_repo_cleanup) also needs a matching SELECT policy. Attached files keep following
-- documents RLS only; this policy covers files that no document or version references yet.

create policy documents_repo_owner_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] <> 'cash-tx'
    and owner_id = (select auth.uid())::text
    and not (select private.document_file_in_use((select private.estate_id()), name))
  );
