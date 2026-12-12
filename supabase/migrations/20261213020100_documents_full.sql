-- Migration 020100: Full document management (docs/01 F18, 04 §18, 05 §4 & §6, 07 §2, T4.05)
-- Adds file names, version notes, accent-insensitive full-text search, validated create/update/version/archive RPCs,
-- default folder repair (BR18.1) and a search RPC that runs under the caller's RLS.

-- 1. Columns and constraints --------------------------------------------------------------------
alter table public.documents add column file_name text check (file_name is null or char_length(file_name) between 1 and 200);
alter table public.documents add constraint documents_tags_limit check (cardinality(tags) <= 10);
alter table public.documents add constraint documents_description_len check (description is null or char_length(description) <= 2000);
alter table public.document_versions add column file_name text check (file_name is null or char_length(file_name) between 1 and 200);
alter table public.document_versions add column note text check (note is null or char_length(note) <= 500);
alter table public.document_folders add constraint document_folders_name_len check (char_length(name) between 2 and 80);

-- Root folders have parent_id null, which the (estate_id, parent_id, name) unique constraint cannot protect.
create unique index document_folders_root_name_uidx
  on public.document_folders (estate_id, lower(name)) where parent_id is null;

-- 2. Accent-insensitive search vector -----------------------------------------------------------
create or replace function private.documents_fill_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search := to_tsvector(
    'simple',
    extensions.unaccent(
      coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' '
      || array_to_string(coalesce(new.tags, '{}'::text[]), ' ')
    )
  );
  return new;
end;
$$;

alter table public.documents disable trigger set_updated_at;
update public.documents set title = title;
alter table public.documents enable trigger set_updated_at;

-- 3. Default folders (BR18.1) -------------------------------------------------------------------
update public.document_folders f set name = v.new_name
from (values
  ('bylaws', 'Peraturan & Tata Tertib', 'AD/ART & Peraturan'),
  ('decrees', 'Surat Keputusan (SK)', 'SK Pengurus'),
  ('letters', 'Surat Menyurat', 'Surat Masuk/Keluar'),
  ('forms', 'Formulir Warga', 'Formulir')
) as v(code, old_name, new_name)
where f.system_code = v.code and f.name = v.old_name and f.parent_id is null
  and not exists (
    select 1 from public.document_folders o
    where o.estate_id = f.estate_id and o.parent_id is null and lower(o.name) = lower(v.new_name)
  );

create or replace function private.ensure_default_document_folders(p_estate_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.document_folders (estate_id, name, system_code, default_access, sort_order)
  select p_estate_id, f.name, f.system_code, f.default_access::public.doc_access_level, f.sort_order
  from (
    values
      ('Laporan Keuangan', 'finance_reports', 'residents', 1),
      ('Notulen Rapat', 'minutes', 'board', 2),
      ('AD/ART & Peraturan', 'bylaws', 'residents', 3),
      ('SK Pengurus', 'decrees', 'board', 4),
      ('Surat Masuk/Keluar', 'letters', 'board', 5),
      ('Formulir', 'forms', 'residents', 6),
      ('Kontrak Vendor', 'contracts', 'board', 7),
      ('Lainnya', 'other', 'board', 8)
  ) as f(name, system_code, default_access, sort_order)
  where not exists (
    select 1 from public.document_folders o
    where o.estate_id = p_estate_id and o.parent_id is null and lower(o.name) = lower(f.name)
  )
  on conflict (estate_id, system_code) where system_code is not null do nothing;
$$;
revoke execute on function private.ensure_default_document_folders(uuid) from public, anon, authenticated;

select private.ensure_default_document_folders(e.id) from public.estates e;

-- 4. Version 1 rows for documents created before versions were tracked --------------------------
insert into public.document_versions (estate_id, document_id, version, file_path, mime_type, size_bytes, uploaded_by, created_at)
select d.estate_id, d.id, d.current_version, d.file_path, d.mime_type, d.size_bytes, d.uploaded_by, d.created_at
from public.documents d
where not exists (
  select 1 from public.document_versions v where v.document_id = d.id and v.version = d.current_version
);

-- 5. Helpers ------------------------------------------------------------------------------------
create or replace function private.doc_mime_allowed(p_mime text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_mime = any (array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ])
$$;

-- Mirrors documents_select so definer RPCs never act on a document the caller cannot see.
create or replace function private.can_read_document(p_access public.doc_access_level, p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_access
    when 'residents' then true
    when 'board' then private.is_board()
    else coalesce(auth.jwt() -> 'roles', '[]'::jsonb) ?| (p_roles::text[])
  end
$$;

-- Writers: sekretaris and super_admin everywhere, bendahara only in the finance folder. Uses fresh roles.
create or replace function private.can_write_document(p_folder_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role_fresh('sekretaris')
    or private.has_role_fresh('super_admin')
    or (p_folder_code = 'finance_reports' and private.has_role_fresh('bendahara'))
$$;

create or replace function private.normalize_doc_tags(p_tags text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_tags text[];
begin
  select coalesce(array_agg(t order by first_pos), '{}'::text[])
  into v_tags
  from (
    select t, min(ord) as first_pos
    from (
      select nullif(btrim(regexp_replace(lower(x), '\s+', ' ', 'g')), '') as t, ord
      from unnest(coalesce(p_tags, '{}'::text[])) with ordinality as u(x, ord)
    ) s
    where t is not null
    group by t
  ) d;

  if cardinality(v_tags) > 10 or exists (select 1 from unnest(v_tags) as t where char_length(t) > 30) then
    raise exception 'documents.errors.invalid_tags' using errcode = 'P0001';
  end if;
  return v_tags;
end;
$$;

create or replace function private.normalize_doc_roles(p_level public.doc_access_level, p_roles public.app_role[])
returns public.app_role[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_roles public.app_role[];
begin
  if p_level <> 'restricted' then
    return '{}'::public.app_role[];
  end if;
  select coalesce(array_agg(distinct r), '{}'::public.app_role[]) into v_roles
  from unnest(coalesce(p_roles, '{}'::public.app_role[])) as r;
  if cardinality(v_roles) = 0 then
    raise exception 'documents.errors.roles_required' using errcode = 'P0001';
  end if;
  return v_roles;
end;
$$;

-- Validates a document file path and its uploaded storage object. Size and MIME come from storage metadata when present.
create or replace function private.verify_document_file(
  p_estate_id uuid,
  p_document_id uuid,
  p_path text,
  p_mime text,
  p_size bigint,
  out o_mime text,
  out o_size bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_meta jsonb;
  v_found boolean;
begin
  if p_path is null
    or p_path !~ ('^' || p_estate_id::text || '/' || p_document_id::text || '/[A-Za-z0-9_-][A-Za-z0-9._-]{0,119}\.[A-Za-z0-9]{2,5}$') then
    raise exception 'documents.errors.invalid_file' using errcode = 'P0001';
  end if;

  select o.metadata, true into v_meta, v_found
  from storage.objects o
  where o.bucket_id = 'documents' and o.name = p_path and o.owner_id = auth.uid()::text;
  if v_found is not true then
    raise exception 'documents.errors.file_missing' using errcode = 'P0001';
  end if;

  o_mime := coalesce(nullif(v_meta ->> 'mimetype', ''), p_mime);
  o_size := coalesce((v_meta ->> 'size')::bigint, p_size);

  if o_mime is null or not private.doc_mime_allowed(o_mime) then
    raise exception 'documents.errors.invalid_file_type' using errcode = 'P0001';
  end if;
  if o_size is null or o_size < 1 or o_size > 20971520 then
    raise exception 'documents.errors.file_too_large' using errcode = 'P0001';
  end if;
end;
$$;

-- 6. RPCs ---------------------------------------------------------------------------------------
create or replace function public.create_document(
  p_document_id uuid,
  p_folder_id uuid,
  p_title text,
  p_description text,
  p_tags text[],
  p_access_level public.doc_access_level,
  p_access_roles public.app_role[],
  p_doc_date date,
  p_file_path text,
  p_file_name text,
  p_mime text,
  p_size bigint
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_folder public.document_folders;
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_file_name text := nullif(btrim(coalesce(p_file_name, '')), '');
  v_tags text[];
  v_roles public.app_role[];
  v_file record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if p_document_id is null then
    raise exception 'documents.errors.invalid_file' using errcode = 'P0001';
  end if;

  select * into v_folder from public.document_folders where id = p_folder_id and estate_id = v_estate_id;
  if v_folder.id is null then
    raise exception 'documents.errors.folder_not_found' using errcode = 'P0001';
  end if;
  if not private.can_write_document(v_folder.system_code) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 200 then
    raise exception 'documents.errors.invalid_title' using errcode = 'P0001';
  end if;
  if v_description is not null and char_length(v_description) > 2000 then
    raise exception 'documents.errors.invalid_description' using errcode = 'P0001';
  end if;
  v_tags := private.normalize_doc_tags(p_tags);
  v_roles := private.normalize_doc_roles(p_access_level, p_access_roles);
  select * into v_file from private.verify_document_file(v_estate_id, p_document_id, p_file_path, p_mime, p_size);

  insert into public.documents (
    id, estate_id, folder_id, title, description, tags, access_level, access_roles,
    current_version, file_path, file_name, mime_type, size_bytes, doc_date, uploaded_by
  ) values (
    p_document_id, v_estate_id, v_folder.id, v_title, v_description, v_tags, p_access_level, v_roles,
    1, p_file_path, left(v_file_name, 200), v_file.o_mime, v_file.o_size, p_doc_date, v_uid
  );

  insert into public.document_versions (estate_id, document_id, version, file_path, file_name, mime_type, size_bytes, uploaded_by)
  values (v_estate_id, p_document_id, 1, p_file_path, left(v_file_name, 200), v_file.o_mime, v_file.o_size, v_uid);

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, v_uid, 'rpc:create_document', 'documents', p_document_id,
    jsonb_build_object('folder_id', v_folder.id, 'access_level', p_access_level, 'access_roles', v_roles, 'version', 1));

  return p_document_id;
end;
$$;
revoke execute on function public.create_document(uuid, uuid, text, text, text[], public.doc_access_level, public.app_role[], date, text, text, text, bigint) from public, anon;
grant execute on function public.create_document(uuid, uuid, text, text, text[], public.doc_access_level, public.app_role[], date, text, text, text, bigint) to authenticated;

create or replace function public.update_document(
  p_document_id uuid,
  p_folder_id uuid,
  p_title text,
  p_description text,
  p_tags text[],
  p_access_level public.doc_access_level,
  p_access_roles public.app_role[],
  p_doc_date date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_doc public.documents;
  v_old_folder public.document_folders;
  v_new_folder public.document_folders;
  v_title text := btrim(coalesce(p_title, ''));
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_tags text[];
  v_roles public.app_role[];
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  select * into v_doc from public.documents
  where id = p_document_id and estate_id = v_estate_id and archived_at is null for update;
  if v_doc.id is null or not private.can_read_document(v_doc.access_level, v_doc.access_roles) then
    raise exception 'documents.errors.not_found' using errcode = 'P0001';
  end if;

  select * into v_old_folder from public.document_folders where id = v_doc.folder_id;
  select * into v_new_folder from public.document_folders where id = p_folder_id and estate_id = v_estate_id;
  if v_new_folder.id is null then
    raise exception 'documents.errors.folder_not_found' using errcode = 'P0001';
  end if;
  if not (private.can_write_document(v_old_folder.system_code) and private.can_write_document(v_new_folder.system_code)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if char_length(v_title) not between 2 and 200 then
    raise exception 'documents.errors.invalid_title' using errcode = 'P0001';
  end if;
  if v_description is not null and char_length(v_description) > 2000 then
    raise exception 'documents.errors.invalid_description' using errcode = 'P0001';
  end if;
  v_tags := private.normalize_doc_tags(p_tags);
  v_roles := private.normalize_doc_roles(p_access_level, p_access_roles);

  update public.documents
  set folder_id = v_new_folder.id,
      title = v_title,
      description = v_description,
      tags = v_tags,
      access_level = p_access_level,
      access_roles = v_roles,
      doc_date = p_doc_date
  where id = v_doc.id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (
    v_estate_id, v_uid, 'rpc:update_document', 'documents', v_doc.id,
    jsonb_build_object('folder_id', v_doc.folder_id, 'title', v_doc.title, 'tags', v_doc.tags,
      'access_level', v_doc.access_level, 'access_roles', v_doc.access_roles, 'doc_date', v_doc.doc_date),
    jsonb_build_object('folder_id', v_new_folder.id, 'title', v_title, 'tags', v_tags,
      'access_level', p_access_level, 'access_roles', v_roles, 'doc_date', p_doc_date)
  );
end;
$$;
revoke execute on function public.update_document(uuid, uuid, text, text, text[], public.doc_access_level, public.app_role[], date) from public, anon;
grant execute on function public.update_document(uuid, uuid, text, text, text[], public.doc_access_level, public.app_role[], date) to authenticated;

-- Replaces the T1.22 version: same first four arguments, now validated, with optional file name and note.
drop function public.add_document_version(uuid, text, text, bigint);
create or replace function public.add_document_version(
  p_document_id uuid,
  p_file_path text,
  p_mime text,
  p_size bigint,
  p_file_name text default null,
  p_note text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_doc public.documents;
  v_folder_code text;
  v_next_version integer;
  v_file record;
  v_file_name text := left(nullif(btrim(coalesce(p_file_name, '')), ''), 200);
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  select * into v_doc from public.documents
  where id = p_document_id and estate_id = v_estate_id and archived_at is null for update;
  if v_doc.id is null or not private.can_read_document(v_doc.access_level, v_doc.access_roles) then
    raise exception 'documents.errors.not_found' using errcode = 'P0001';
  end if;

  select system_code into v_folder_code from public.document_folders where id = v_doc.folder_id;
  if not private.can_write_document(v_folder_code) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'documents.errors.invalid_note' using errcode = 'P0001';
  end if;
  select * into v_file from private.verify_document_file(v_estate_id, v_doc.id, p_file_path, p_mime, p_size);

  -- Keep the previous file downloadable even when version 1 was recorded before versions were tracked.
  insert into public.document_versions (estate_id, document_id, version, file_path, file_name, mime_type, size_bytes, uploaded_by)
  values (v_estate_id, v_doc.id, v_doc.current_version, v_doc.file_path, v_doc.file_name, v_doc.mime_type, v_doc.size_bytes, v_doc.uploaded_by)
  on conflict (document_id, version) do nothing;

  v_next_version := v_doc.current_version + 1;

  insert into public.document_versions (estate_id, document_id, version, file_path, file_name, mime_type, size_bytes, uploaded_by, note)
  values (v_estate_id, v_doc.id, v_next_version, p_file_path, v_file_name, v_file.o_mime, v_file.o_size, v_uid, v_note);

  update public.documents
  set current_version = v_next_version,
      file_path = p_file_path,
      file_name = v_file_name,
      mime_type = v_file.o_mime,
      size_bytes = v_file.o_size
  where id = v_doc.id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, v_uid, 'rpc:add_document_version', 'documents', v_doc.id,
    jsonb_build_object('version', v_next_version));

  return v_next_version;
end;
$$;
revoke execute on function public.add_document_version(uuid, text, text, bigint, text, text) from public, anon;
grant execute on function public.add_document_version(uuid, text, text, bigint, text, text) to authenticated;

create or replace function public.archive_document(p_document_id uuid)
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
  where id = p_document_id and estate_id = v_estate_id and archived_at is null for update;
  if v_doc.id is null or not private.can_read_document(v_doc.access_level, v_doc.access_roles) then
    raise exception 'documents.errors.not_found' using errcode = 'P0001';
  end if;

  select system_code into v_folder_code from public.document_folders where id = v_doc.folder_id;
  if not private.can_write_document(v_folder_code) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  update public.documents set archived_at = now() where id = v_doc.id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data)
  values (v_estate_id, v_uid, 'rpc:archive_document', 'documents', v_doc.id, jsonb_build_object('archived', true));
end;
$$;
revoke execute on function public.archive_document(uuid) from public, anon;
grant execute on function public.archive_document(uuid) to authenticated;

-- Security invoker: documents RLS decides what each caller can search.
create or replace function public.search_documents(
  p_query text default null,
  p_folder_id uuid default null,
  p_year integer default null,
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
  updated_at timestamptz
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query tsquery;
begin
  if nullif(btrim(coalesce(p_query, '')), '') is not null then
    select to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' & '))
    into v_query
    from (
      select w
      from regexp_split_to_table(lower(extensions.unaccent(left(p_query, 200))), '[^[:alnum:]]+') as w
      where w <> ''
      limit 8
    ) words;
  end if;

  return query
  select d.id, d.folder_id, d.title, d.description, d.tags, d.access_level, d.access_roles, d.current_version,
    d.file_path, d.file_name, d.mime_type, d.size_bytes, d.doc_date, d.uploaded_by, d.created_at, d.updated_at
  from public.documents d
  where d.archived_at is null
    and (p_folder_id is null or d.folder_id = p_folder_id)
    and (p_year is null
      or extract(year from coalesce(d.doc_date, (d.created_at at time zone 'Asia/Jakarta')::date))::integer = p_year)
    and (v_query is null or d.search @@ v_query)
  order by
    case when v_query is null then 0 else ts_rank(d.search, v_query) end desc,
    d.doc_date desc nulls last,
    d.created_at desc
  limit greatest(1, least(coalesce(p_limit, 200), 500));
end;
$$;
revoke execute on function public.search_documents(text, uuid, integer, integer) from public, anon;
grant execute on function public.search_documents(text, uuid, integer, integer) to authenticated;

create or replace function public.list_document_years()
returns integer[]
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(array_agg(y order by y desc), '{}'::integer[])
  from (
    select distinct extract(year from coalesce(d.doc_date, (d.created_at at time zone 'Asia/Jakarta')::date))::integer as y
    from public.documents d
    where d.archived_at is null
  ) s
$$;
revoke execute on function public.list_document_years() from public, anon;
grant execute on function public.list_document_years() to authenticated;

-- 7. Audit viewer and anomaly alerts (docs/05 §10, T4.06) ---------------------------------------
create index audit_logs_estate_table_time_idx on public.audit_logs (estate_id, table_name, created_at desc);

-- Keyset-paginated audit log. Only the names of changed columns leave the database, never the values,
-- so identity or contact data stored in old_data/new_data cannot be exposed here.
create or replace function public.list_audit_logs(
  p_actor_id uuid default null,
  p_table text default null,
  p_action text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 50,
  p_before_created_at timestamptz default null,
  p_before_id bigint default null
)
returns table (
  id bigint,
  created_at timestamptz,
  actor_id uuid,
  actor_name text,
  action text,
  table_name text,
  record_id uuid,
  changed_fields text[]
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
  if not private.aal2() or not (private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.created_at,
    a.actor_id,
    p.full_name,
    a.action,
    a.table_name,
    a.record_id,
    case
      when a.new_data is null then '{}'::text[]
      when a.old_data is null then coalesce(
        (select array_agg(k order by k) from jsonb_object_keys(a.new_data) as k
         where k not in ('updated_at', 'search')), '{}'::text[])
      else coalesce(
        (select array_agg(k order by k) from jsonb_object_keys(a.new_data) as k
         where k not in ('updated_at', 'search') and a.new_data -> k is distinct from a.old_data -> k), '{}'::text[])
    end
  from public.audit_logs a
  left join public.profiles p on p.id = a.actor_id
  where a.estate_id = v_estate_id
    and (p_actor_id is null or a.actor_id = p_actor_id)
    and (p_table is null or a.table_name = p_table)
    and (p_action is null or a.action = p_action)
    and (p_from is null or a.created_at >= p_from)
    and (p_to is null or a.created_at < p_to)
    and (p_before_created_at is null or (a.created_at, a.id) < (p_before_created_at, coalesce(p_before_id, 9223372036854775807)))
  order by a.created_at desc, a.id desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
end;
$$;
revoke execute on function public.list_audit_logs(uuid, text, text, timestamptz, timestamptz, integer, timestamptz, bigint) from public, anon;
grant execute on function public.list_audit_logs(uuid, text, text, timestamptz, timestamptz, integer, timestamptz, bigint) to authenticated;

-- Filter choices drawn from the last 90 days: actors (max 200), tables and actions.
create or replace function public.get_audit_filter_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_since timestamptz := now() - interval '90 days';
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() or not (private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'actors', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.actor_id, 'name', s.name) order by s.name)
      from (
        select a.actor_id, coalesce(max(p.full_name), 'Pengguna') as name
        from public.audit_logs a
        left join public.profiles p on p.id = a.actor_id
        where a.estate_id = v_estate_id and a.actor_id is not null and a.created_at >= v_since
        group by a.actor_id
        order by max(a.created_at) desc
        limit 200
      ) s
    ), '[]'::jsonb),
    'tables', coalesce((
      select jsonb_agg(t order by t)
      from (select distinct a.table_name as t from public.audit_logs a
            where a.estate_id = v_estate_id and a.table_name is not null and a.created_at >= v_since) s
    ), '[]'::jsonb),
    'actions', coalesce((
      select jsonb_agg(t order by t)
      from (select distinct a.action as t from public.audit_logs a
            where a.estate_id = v_estate_id and a.created_at >= v_since) s
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.get_audit_filter_options() from public, anon;
grant execute on function public.get_audit_filter_options() to authenticated;

-- Anomaly rules (docs/05 §10). Day buckets use the estate timezone; p_days = 1 means today only.
--   reveal_burst            more than 10 successful NIK/KK reveals by one actor in a day
--   reveal_failed           3 or more failed reveals by one actor in a day
--   void_burst              more than 3 cash transactions voided by one actor in a day
--   self_approved_payment   transfer payment approved by the account that submitted it
--   panic_cancel_burst      3 or more panic alarms cancelled by one user in a day
-- "Login pengurus dari perangkat baru" is not implemented: no table records login devices yet.
create or replace function private.compute_security_alerts(p_estate_id uuid, p_days integer)
returns table (
  alert_key text,
  kind text,
  severity text,
  alert_date date,
  actor_id uuid,
  event_count integer,
  first_at timestamptz,
  last_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_since timestamptz;
begin
  select coalesce(e.timezone, 'Asia/Jakarta') into v_tz from public.estates e where e.id = p_estate_id;
  if v_tz is null then
    return;
  end if;
  v_since := ((now() at time zone v_tz)::date - (greatest(coalesce(p_days, 1), 1) - 1))::timestamp at time zone v_tz;

  return query
  with raw as (
    select 'reveal_burst'::text as k, 'high'::text as sev, s.actor_id as who,
      (s.created_at at time zone v_tz)::date as d, count(*)::integer as n,
      min(s.created_at) as f, max(s.created_at) as l
    from public.sensitive_access_logs s
    where s.estate_id = p_estate_id and s.success and s.created_at >= v_since
    group by s.actor_id, (s.created_at at time zone v_tz)::date
    having count(*) > 10
    union all
    select 'reveal_failed', 'medium', s.actor_id, (s.created_at at time zone v_tz)::date, count(*)::integer,
      min(s.created_at), max(s.created_at)
    from public.sensitive_access_logs s
    where s.estate_id = p_estate_id and not s.success and s.created_at >= v_since
    group by s.actor_id, (s.created_at at time zone v_tz)::date
    having count(*) >= 3
    union all
    select 'void_burst', 'medium', t.voided_by, (t.voided_at at time zone v_tz)::date, count(*)::integer,
      min(t.voided_at), max(t.voided_at)
    from public.cash_transactions t
    where t.estate_id = p_estate_id and t.voided_at >= v_since and t.voided_by is not null
    group by t.voided_by, (t.voided_at at time zone v_tz)::date
    having count(*) > 3
    union all
    select 'self_approved_payment', 'high', p.reviewed_by, (p.reviewed_at at time zone v_tz)::date, count(*)::integer,
      min(p.reviewed_at), max(p.reviewed_at)
    from public.payments p
    where p.estate_id = p_estate_id and p.status = 'approved' and p.method = 'transfer'
      and p.reviewed_by is not null and p.reviewed_by = p.submitted_by and p.reviewed_at >= v_since
    group by p.reviewed_by, (p.reviewed_at at time zone v_tz)::date
    union all
    select 'panic_cancel_burst', 'low', e.triggered_by, (e.cancelled_at at time zone v_tz)::date, count(*)::integer,
      min(e.cancelled_at), max(e.cancelled_at)
    from public.panic_events e
    where e.estate_id = p_estate_id and e.status = 'cancelled' and e.cancelled_at >= v_since
    group by e.triggered_by, (e.cancelled_at at time zone v_tz)::date
    having count(*) >= 3
  )
  select r.k || ':' || r.who::text || ':' || r.d::text, r.k, r.sev, r.d, r.who, r.n, r.f, r.l
  from raw r;
end;
$$;
revoke execute on function private.compute_security_alerts(uuid, integer) from public, anon, authenticated;

create or replace function public.list_security_alerts(p_days integer default 7)
returns table (
  alert_key text,
  kind text,
  severity text,
  alert_date date,
  actor_id uuid,
  actor_name text,
  event_count integer,
  first_at timestamptz,
  last_at timestamptz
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
  if not private.aal2() or not private.has_role_fresh('super_admin') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return query
  select a.alert_key, a.kind, a.severity, a.alert_date, a.actor_id, p.full_name, a.event_count, a.first_at, a.last_at
  from private.compute_security_alerts(v_estate_id, least(greatest(coalesce(p_days, 7), 1), 30)) a
  left join public.profiles p on p.id = a.actor_id
  order by a.alert_date desc,
    case a.severity when 'high' then 0 when 'medium' then 1 else 2 end,
    a.last_at desc;
end;
$$;
revoke execute on function public.list_security_alerts(integer) from public, anon;
grant execute on function public.list_security_alerts(integer) to authenticated;

-- 8. Alert notifications (docs/07 §5 security.alert) ---------------------------------------------
create or replace function private.run_security_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_estate record;
  v_alert record;
  v_new_uids uuid[];
  v_label text;
  v_sent integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('security_alerts', 'running') returning id into v_run_id;

  for v_estate in select e.id from public.estates e loop
    for v_alert in
      select a.*, coalesce(p.full_name, 'Pengguna') as actor_name
      from private.compute_security_alerts(v_estate.id, 2) a
      left join public.profiles p on p.id = a.actor_id
    loop
      with ins as (
        insert into private.sent_reminders (entity_id, user_id, kind)
        select md5(v_alert.alert_key)::uuid, ur.user_id, 'security.alert'
        from public.user_roles ur
        where ur.estate_id = v_estate.id and ur.role = 'super_admin' and ur.revoked_at is null
        on conflict (entity_id, user_id, kind) do nothing
        returning user_id
      )
      select coalesce(array_agg(user_id), '{}'::uuid[]) into v_new_uids from ins;

      if cardinality(v_new_uids) > 0 then
        v_label := case v_alert.kind
          when 'reveal_burst' then 'Pembukaan NIK/No. KK berulang'
          when 'reveal_failed' then 'Pembukaan NIK/No. KK gagal berulang'
          when 'void_burst' then 'Pembatalan transaksi kas berulang'
          when 'self_approved_payment' then 'Pembayaran disetujui oleh pengunggahnya sendiri'
          else 'Pembatalan alarm darurat berulang'
        end;
        v_sent := v_sent + private.notify_users(
          v_estate.id,
          v_new_uids,
          'system',
          'Peringatan keamanan',
          format('%s: %s kejadian oleh %s pada %s.', v_label, v_alert.event_count, v_alert.actor_name,
            to_char(v_alert.alert_date, 'DD-MM-YYYY')),
          '/admin/audit',
          jsonb_build_object('event', 'security.alert', 'kind', v_alert.kind, 'alert_key', v_alert.alert_key),
          'high',
          true
        );
      end if;
    end loop;
  end loop;

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_sent where id = v_run_id;
  return v_sent;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;
revoke execute on function private.run_security_alerts() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'security_alerts') then
      perform cron.unschedule('security_alerts');
    end if;
    perform cron.schedule('security_alerts', '*/30 * * * *', 'select private.run_security_alerts();');
  end if;
end $$;
