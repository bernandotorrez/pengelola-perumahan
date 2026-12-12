-- Migration 020100: Restore archived documents (docs/01 F16, 07 §2.x, T4.05 follow-up)
-- documents_select hides archived rows from everyone, so both RPCs are SECURITY DEFINER like archive_document and
-- apply the same visibility rule (can_read_document) plus the same write rule (can_write_document) per folder.

create or replace function public.list_archived_documents(
  p_folder_id uuid default null,
  p_limit integer default 200
)
returns table (
  id uuid,
  folder_id uuid,
  title text,
  description text,
  tags text[],
  access_level public.doc_access_level,
  access_roles public.app_role[],
  current_version integer,
  file_path text,
  file_name text,
  mime_type text,
  size_bytes bigint,
  doc_date date,
  uploaded_by uuid,
  created_at timestamptz,
  updated_at timestamptz,
  archived_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  return query
  select d.id, d.folder_id, d.title, d.description, d.tags, d.access_level, d.access_roles, d.current_version,
    d.file_path, d.file_name, d.mime_type, d.size_bytes, d.doc_date, d.uploaded_by, d.created_at, d.updated_at,
    d.archived_at
  from public.documents d
  join public.document_folders f on f.id = d.folder_id and f.estate_id = d.estate_id
  where d.estate_id = v_estate_id
    and d.archived_at is not null
    and (p_folder_id is null or d.folder_id = p_folder_id)
    and private.can_read_document(d.access_level, d.access_roles)
    and private.can_write_document(f.system_code)
  order by d.archived_at desc, d.id
  limit greatest(1, least(coalesce(p_limit, 200), 500));
end;
$$;
revoke execute on function public.list_archived_documents(uuid, integer) from public, anon;
grant execute on function public.list_archived_documents(uuid, integer) to authenticated;

create or replace function public.restore_document(p_document_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_doc public.documents;
  v_folder_code text;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  select * into v_doc from public.documents
  where id = p_document_id and estate_id = v_estate_id and archived_at is not null for update;
  if v_doc.id is null or not private.can_read_document(v_doc.access_level, v_doc.access_roles) then
    raise exception 'documents.errors.not_found' using errcode = 'P0001';
  end if;

  select system_code into v_folder_code from public.document_folders where id = v_doc.folder_id;
  if not private.can_write_document(v_folder_code) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  update public.documents set archived_at = null where id = v_doc.id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, v_uid, 'rpc:restore_document', 'documents', v_doc.id, jsonb_build_object('archived', false));
end;
$$;
revoke execute on function public.restore_document(uuid) from public, anon;
grant execute on function public.restore_document(uuid) to authenticated;
