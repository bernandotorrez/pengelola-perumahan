-- Migration 020200: Let uploaders remove their own repository files that were never attached to a document (T4.05)
-- The client uploads first and registers the document afterwards; if registration fails it deletes the object.
-- Files referenced by a document or version can never be deleted this way, even when RLS hides that document.

create or replace function private.document_file_in_use(p_estate_id uuid, p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.documents d where d.estate_id = p_estate_id and d.file_path = p_path)
    or exists (select 1 from public.document_versions v where v.estate_id = p_estate_id and v.file_path = p_path)
$$;

create policy documents_repo_cleanup on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] <> 'cash-tx'
    and owner_id = (select auth.uid())::text
    and (select private.aal2())
    and (select private.has_any_role(array['sekretaris','super_admin','bendahara']))
    and not (select private.document_file_in_use((select private.estate_id()), name))
  );
