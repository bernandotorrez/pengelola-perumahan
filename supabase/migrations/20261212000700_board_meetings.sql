create or replace function private.can_create_event(p_kind public.event_kind, p_type public.audience_type, p_rts uuid[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.has_any_role(array['sekretaris', 'ketua_rw', 'super_admin'])
    or (p_kind = 'community_activity' and private.has_role('ketua_rt')
      and p_type = 'rts' and cardinality(p_rts) > 0 and p_rts <@ private.rt_scopes())
  )
$$;

create table public.meeting_minutes (
  event_id uuid primary key,
  estate_id uuid not null references public.estates(id),
  summary_md text not null default '' check (char_length(summary_md) <= 12000),
  decisions jsonb not null default '[]' check (jsonb_typeof(decisions) = 'array'),
  published_at timestamptz,
  published_by uuid references auth.users(id),
  document_id uuid unique references public.documents(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (estate_id, event_id) references public.events(estate_id, id)
);

create table public.meeting_action_items (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  event_id uuid not null,
  title text not null check (char_length(btrim(title)) between 3 and 300),
  assignee_id uuid references auth.users(id),
  due_date date,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (estate_id, event_id) references public.events(estate_id, id)
);
create index meeting_actions_event_idx on public.meeting_action_items (estate_id, event_id);
create index meeting_actions_assignee_open_idx on public.meeting_action_items (estate_id, assignee_id) where done_at is null;

create table public.meeting_attachments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  event_id uuid not null,
  label text not null check (char_length(btrim(label)) between 1 and 200),
  file_path text not null unique,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (estate_id, event_id) references public.events(estate_id, id),
  check (file_path ~ ('^' || estate_id || '/' || event_id || '/[a-f0-9-]{36}\.(pdf|jpg|png|webp)$'))
);
create index meeting_attachments_event_idx on public.meeting_attachments (estate_id, event_id);

alter table public.meeting_minutes enable row level security;
alter table public.meeting_minutes force row level security;
alter table public.meeting_action_items enable row level security;
alter table public.meeting_action_items force row level security;
alter table public.meeting_attachments enable row level security;
alter table public.meeting_attachments force row level security;
revoke all on public.meeting_minutes, public.meeting_action_items, public.meeting_attachments from anon, authenticated;
grant select on public.meeting_minutes, public.meeting_action_items, public.meeting_attachments to authenticated;
grant insert (estate_id, event_id, label, file_path) on public.meeting_attachments to authenticated;

create policy meeting_minutes_read on public.meeting_minutes for select to authenticated using (
  estate_id = (select private.estate_id()) and (select private.is_board()) and (select private.aal2())
);
create policy meeting_actions_read on public.meeting_action_items for select to authenticated using (
  estate_id = (select private.estate_id()) and (select private.is_board()) and (select private.aal2())
);
create policy meeting_attachments_read on public.meeting_attachments for select to authenticated using (
  estate_id = (select private.estate_id()) and exists (
    select 1 from public.events e where e.id = event_id and e.estate_id = meeting_attachments.estate_id
      and e.kind = 'board_meeting'
  )
);
create policy meeting_attachments_write on public.meeting_attachments for insert to authenticated with check (
  estate_id = (select private.estate_id()) and exists (
    select 1 from public.events e where e.id = event_id and e.estate_id = meeting_attachments.estate_id
      and e.kind = 'board_meeting' and e.status = 'scheduled'
      and private.can_edit_event(e.created_by, e.kind, e.audience_type, e.audience_rt_ids)
  )
);

create trigger set_updated_at before update on public.meeting_minutes
  for each row execute function private.set_updated_at();

create function private.is_meeting_manager()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.aal2() and private.has_any_role(array['sekretaris', 'ketua_rw', 'super_admin']) $$;

create function private.can_write_minutes()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.aal2() and private.has_role('sekretaris') $$;

create function public.list_meeting_invitees()
returns table(user_id uuid, full_name text, roles public.app_role[])
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name, array_agg(distinct r.role order by r.role)
  from public.profiles p
  join public.user_roles r on r.user_id = p.id and r.estate_id = p.estate_id and r.revoked_at is null
  where p.estate_id = private.estate_id() and p.anonymized_at is null and private.is_meeting_manager()
  group by p.id, p.full_name
  order by p.full_name, p.id
$$;

create function public.invite_to_meeting(p_event_id uuid, p_user_ids uuid[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_users uuid[];
begin
  if not private.is_meeting_manager() then
    raise exception 'meeting_forbidden' using errcode = '42501';
  end if;
  select * into v_event from public.events where id = p_event_id and estate_id = private.estate_id()
    and kind = 'board_meeting' and status = 'scheduled' and start_at > now() for update;
  if not found then
    raise exception 'meeting_unavailable' using errcode = '42501';
  end if;
  if p_user_ids is null or exists (
    select 1 from unnest(p_user_ids) u(id) where not exists (
      select 1 from public.list_meeting_invitees() p where p.user_id = u.id
    )
  ) then
    raise exception 'invalid_invitees' using errcode = '23514';
  end if;
  with invited as (
    insert into public.event_attendees as a (event_id, user_id, estate_id, invited)
    select distinct p_event_id, u.id, v_event.estate_id, true from unnest(p_user_ids) u(id)
    on conflict (event_id, user_id) do update set invited = true where not a.invited
    returning user_id
  )
  select array_agg(user_id) into v_users from invited;
  return private.notify_users(v_event.estate_id, v_users, 'event', 'Undangan rapat', v_event.title,
    '/kegiatan/' || p_event_id, jsonb_build_object('event_id', p_event_id));
end;
$$;

create function public.list_meeting_attendees(p_event_id uuid)
returns table(user_id uuid, full_name text, rsvp public.rsvp_status, attended boolean)
language sql stable security definer set search_path = ''
as $$
  select a.user_id, p.full_name, a.rsvp, a.attended
  from public.events e
  join public.event_attendees a on a.event_id = e.id and a.estate_id = e.estate_id and a.invited
  join public.profiles p on p.id = a.user_id and p.estate_id = e.estate_id
  where e.id = p_event_id and e.estate_id = private.estate_id() and e.kind = 'board_meeting'
    and private.is_board() and private.aal2()
  order by p.full_name, a.user_id
$$;

create function public.save_meeting_minutes(
  p_event_id uuid, p_summary text, p_decisions jsonb, p_present_user_ids uuid[]
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
begin
  if not private.can_write_minutes() then
    raise exception 'meeting_forbidden' using errcode = '42501';
  end if;
  perform from public.events where id = p_event_id and estate_id = v_estate
    and kind = 'board_meeting' and status <> 'cancelled' and start_at <= now() for update;
  if not found or exists (
    select 1 from public.meeting_minutes where event_id = p_event_id and estate_id = v_estate and published_at is not null
  ) then
    raise exception 'meeting_minutes_unavailable' using errcode = '42501';
  end if;
  if jsonb_typeof(p_decisions) is distinct from 'array' or jsonb_array_length(p_decisions) > 60
    or exists (select 1 from jsonb_array_elements(p_decisions) d(value)
      where jsonb_typeof(d.value -> 'text') is distinct from 'string' or char_length(btrim(d.value ->> 'text')) not between 1 and 1000)
    or exists (
      select 1 from unnest(p_present_user_ids) u(id) where not exists (
        select 1 from public.event_attendees a where a.estate_id = v_estate and a.event_id = p_event_id
          and a.invited and a.user_id = u.id
      )
    )
  then
    raise exception 'invalid_meeting_minutes' using errcode = '23514';
  end if;

  insert into public.meeting_minutes (event_id, estate_id, summary_md, decisions)
  values (p_event_id, v_estate, btrim(coalesce(p_summary, '')), p_decisions)
  on conflict (event_id) do update set summary_md = excluded.summary_md, decisions = excluded.decisions;

  update public.event_attendees
    set attended = user_id = any(coalesce(p_present_user_ids, '{}'::uuid[])),
        checked_in_at = case when user_id = any(coalesce(p_present_user_ids, '{}'::uuid[]))
          then coalesce(checked_in_at, now()) end
    where event_id = p_event_id and estate_id = v_estate and invited;
end;
$$;

create function public.add_meeting_action_item(
  p_event_id uuid, p_title text, p_assignee uuid, p_due_date date
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_id uuid;
begin
  if not private.can_write_minutes() then
    raise exception 'meeting_forbidden' using errcode = '42501';
  end if;
  perform from public.meeting_minutes where event_id = p_event_id and estate_id = v_estate
    and published_at is null for update;
  if not found then
    raise exception 'meeting_minutes_unavailable' using errcode = '42501';
  end if;
  if not exists (select 1 from public.list_meeting_invitees() where user_id = p_assignee) or p_due_date is null then
    raise exception 'invalid_meeting_assignee' using errcode = '23514';
  end if;
  insert into public.meeting_action_items (estate_id, event_id, title, assignee_id, due_date)
  values (v_estate, p_event_id, btrim(p_title), p_assignee, p_due_date) returning id into v_id;
  update public.meeting_minutes set updated_at = now() where event_id = p_event_id and estate_id = v_estate;
  return v_id;
end;
$$;

create function public.list_my_meeting_actions()
returns table(id uuid, title text, due_date date, event_id uuid)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.title, a.due_date, a.event_id
  from public.meeting_action_items a
  where a.estate_id = private.estate_id() and a.assignee_id = auth.uid() and a.done_at is null
  order by a.due_date nulls last, a.created_at, a.id
$$;

create function public.complete_action_item(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.meeting_action_items set done_at = coalesce(done_at, now())
  where id = p_id and estate_id = private.estate_id()
    and (assignee_id = auth.uid() or private.can_write_minutes());
  if not found then
    raise exception 'meeting_action_forbidden' using errcode = '42501';
  end if;
end;
$$;

create function public.publish_minutes(
  p_event_id uuid, p_document_id uuid, p_minutes_updated_at timestamptz, p_event_updated_at timestamptz
)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_event public.events;
  v_minutes public.meeting_minutes;
  v_file text := v_estate || '/' || p_document_id || '/' || p_event_id || '.pdf';
  v_size bigint;
  v_timezone text;
  v_folder uuid;
begin
  if not private.can_write_minutes() then
    raise exception 'meeting_forbidden' using errcode = '42501';
  end if;
  select * into v_event from public.events where id = p_event_id and estate_id = v_estate
    and kind = 'board_meeting' and status <> 'cancelled' and end_at <= now() for update;
  if not found then
    raise exception 'meeting_unavailable' using errcode = '42501';
  end if;
  select * into v_minutes from public.meeting_minutes where event_id = p_event_id and estate_id = v_estate for update;
  if not found or v_minutes.summary_md = '' then
    raise exception 'meeting_minutes_unavailable' using errcode = '42501';
  end if;
  if v_minutes.document_id = p_document_id then return; end if;
  if v_minutes.published_at is not null or v_minutes.updated_at is distinct from p_minutes_updated_at
    or v_event.updated_at is distinct from p_event_updated_at then
    raise exception 'meeting_minutes_changed';
  end if;
  select (o.metadata ->> 'size')::bigint into v_size
    from storage.objects o where o.bucket_id = 'documents' and o.name = v_file
      and o.owner_id = auth.uid()::text and o.metadata ->> 'mimetype' = 'application/pdf';
  if v_size is null or v_size not between 1 and 20971520 then
    raise exception 'meeting_pdf_missing' using errcode = '23514';
  end if;

  insert into public.document_folders (estate_id, name, system_code, default_access, sort_order)
  values (v_estate, 'Notulen Rapat', 'minutes', 'board', 2)
  on conflict (estate_id, system_code) where system_code is not null do nothing;
  select id into v_folder from public.document_folders where estate_id = v_estate and system_code = 'minutes';
  select timezone into v_timezone from public.estates where id = v_estate;

  insert into public.documents (id, estate_id, folder_id, title, access_level, file_path, mime_type, size_bytes, doc_date)
  values (p_document_id, v_estate, v_folder, 'Notulen: ' || v_event.title, 'board', v_file,
    'application/pdf', v_size, (v_event.start_at at time zone v_timezone)::date);
  insert into public.document_versions (estate_id, document_id, version, file_path, mime_type, size_bytes)
  values (v_estate, p_document_id, 1, v_file, 'application/pdf', v_size);
  update public.meeting_minutes set document_id = p_document_id, published_at = now(), published_by = auth.uid()
    where event_id = p_event_id and estate_id = v_estate;
end;
$$;

revoke all on function public.list_meeting_invitees(), public.invite_to_meeting(uuid, uuid[]),
  public.list_meeting_attendees(uuid), public.save_meeting_minutes(uuid, text, jsonb, uuid[]),
  public.add_meeting_action_item(uuid, text, uuid, date), public.list_my_meeting_actions(),
  public.complete_action_item(uuid), public.publish_minutes(uuid, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.list_meeting_invitees(), public.invite_to_meeting(uuid, uuid[]),
  public.list_meeting_attendees(uuid), public.save_meeting_minutes(uuid, text, jsonb, uuid[]),
  public.add_meeting_action_item(uuid, text, uuid, date), public.list_my_meeting_actions(),
  public.complete_action_item(uuid), public.publish_minutes(uuid, uuid, timestamptz, timestamptz) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('meeting-attachments', 'meeting-attachments', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy meeting_attachments_storage_read on storage.objects for select to authenticated using (
  bucket_id = 'meeting-attachments' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and exists (select 1 from public.meeting_attachments a where a.file_path = name and a.estate_id = (select private.estate_id()))
);
create policy meeting_attachments_storage_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'meeting-attachments' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and cardinality(storage.foldername(name)) = 2 and exists (
    select 1 from public.events e where e.estate_id = (select private.estate_id()) and e.id::text = (storage.foldername(name))[2]
      and e.kind = 'board_meeting' and e.status = 'scheduled' and private.can_edit_event(e.created_by, e.kind, e.audience_type, e.audience_rt_ids)
  )
);
create policy meeting_attachments_storage_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'meeting-attachments' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and owner_id = (select auth.uid())::text and not exists (
    select 1 from public.meeting_attachments a where a.file_path = name and a.estate_id = (select private.estate_id())
  )
);
create policy meeting_pdf_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'documents' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and (select private.can_write_minutes()) and owner_id = (select auth.uid())::text
  and exists (
    select 1 from public.meeting_minutes m
    where m.estate_id = (select private.estate_id()) and m.event_id::text || '.pdf' = storage.filename(name)
  )
  and not exists (
    select 1 from public.documents d where d.estate_id = (select private.estate_id()) and d.file_path = name
  )
);
