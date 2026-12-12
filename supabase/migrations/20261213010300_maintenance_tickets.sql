-- Migration 010300: Maintenance tickets, status timeline, report linkage, expense posting and routine schedules
-- (docs/01 F15 BR15.2-15.4, 04 §16, 05 §4, 06 §7, 07 §2.7, T4.02, T4.03 tables)

-- ---------------------------------------------------------------------------
-- Role helpers (fresh lookups, never the JWT, because they gate writes)
-- ---------------------------------------------------------------------------
create function private.has_board_role_fresh()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.estate_id = private.estate_id() and ur.revoked_at is null
      and ur.role in ('super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security')
  )
$$;

create function private.is_ticket_manager_fresh()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('sekretaris')
$$;

-- Any board member (with MFA) or a security guard can open a ticket (05 §4).
create function private.can_create_ticket()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (private.aal2() and private.has_board_role_fresh()) or private.has_role_fresh('security')
$$;

-- Managers and the ticket's own assignee can move it along.
create function private.can_manage_ticket(p_assignee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.is_ticket_manager_fresh() or (p_assignee is not null and p_assignee = auth.uid() and private.has_board_role_fresh())
  )
$$;

revoke all on function private.has_board_role_fresh(), private.is_ticket_manager_fresh(),
  private.can_create_ticket(), private.can_manage_ticket(uuid) from public, anon, authenticated;
grant execute on function private.has_board_role_fresh(), private.is_ticket_manager_fresh(),
  private.can_create_ticket(), private.can_manage_ticket(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Routine maintenance schedules
-- ---------------------------------------------------------------------------
create table public.maintenance_schedules (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  facility_id uuid not null references public.facilities(id),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  interval public.maintenance_interval not null,
  next_due_date date not null,
  lead_days smallint not null default 7 check (lead_days between 0 and 60),
  vendor_id uuid references public.vendors(id),
  assignee_id uuid references auth.users(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id)
);
create index maint_sched_due_idx on public.maintenance_schedules (next_due_date) where is_active;
create index maint_sched_facility_idx on public.maintenance_schedules (facility_id);
create index maint_sched_vendor_idx on public.maintenance_schedules (vendor_id);
create index maint_sched_assignee_idx on public.maintenance_schedules (assignee_id);
create index maint_sched_estate_idx on public.maintenance_schedules (estate_id);

-- Moves a due date forward by whole intervals until it is after p_after. Always counts from the
-- original date so month-end dates do not drift (31 Jan + 1 month, then + 2 months, ...).
create function private.advance_due_date(p_due date, p_interval public.maintenance_interval, p_after date)
returns date
language plpgsql immutable set search_path = ''
as $$
declare
  v_step interval := case p_interval
    when 'weekly' then interval '7 days' when 'monthly' then interval '1 month'
    when 'quarterly' then interval '3 months' when 'semiannual' then interval '6 months'
    else interval '1 year' end;
  v_next date;
  v_n integer := 1;
begin
  loop
    v_next := (p_due + v_step * v_n)::date;
    exit when v_next > p_after or v_n >= 2000;
    v_n := v_n + 1;
  end loop;
  return v_next;
end;
$$;

create trigger set_updated_at before update on public.maintenance_schedules
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.maintenance_schedules
  for each row execute function private.audit_row();

alter table public.maintenance_schedules enable row level security;
revoke all on public.maintenance_schedules from public, anon, authenticated;
grant select on public.maintenance_schedules to authenticated;
grant insert (id, estate_id, facility_id, title, interval, next_due_date, lead_days, vendor_id, assignee_id, is_active)
  on public.maintenance_schedules to authenticated;
grant update (facility_id, title, interval, next_due_date, lead_days, vendor_id, assignee_id, is_active)
  on public.maintenance_schedules to authenticated;

create policy maint_sched_read on public.maintenance_schedules for select to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_view_operations()));
create policy maint_sched_create on public.maintenance_schedules for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));
create policy maint_sched_edit on public.maintenance_schedules for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.is_operations_manager()))
  with check (estate_id = (select private.estate_id()) and (select private.is_operations_manager()));

-- A vendor must be active and an assignee must hold a board role in the same estate.
create function private.maintenance_refs_valid(p_estate uuid, p_facility uuid, p_vendor uuid, p_assignee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (p_facility is null or exists (
      select 1 from public.facilities f where f.id = p_facility and f.estate_id = p_estate and f.is_active))
    and (p_vendor is null or exists (
      select 1 from public.vendors v where v.id = p_vendor and v.estate_id = p_estate and v.status = 'active'))
    and (p_assignee is null or exists (
      select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
      where ur.user_id = p_assignee and ur.estate_id = p_estate and ur.revoked_at is null and p.anonymized_at is null
        and ur.role in ('super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security')))
$$;
revoke all on function private.maintenance_refs_valid(uuid, uuid, uuid, uuid) from public, anon, authenticated;

create function private.validate_maintenance_schedule()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.maintenance_refs_valid(new.estate_id, new.facility_id, new.vendor_id, new.assignee_id) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_maintenance_schedule() from public, anon, authenticated;
create trigger validate_maintenance_schedule
  before insert or update of facility_id, vendor_id, assignee_id on public.maintenance_schedules
  for each row execute function private.validate_maintenance_schedule();

-- ---------------------------------------------------------------------------
-- Tickets and their event timeline
-- ---------------------------------------------------------------------------
create table public.maintenance_tickets (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  facility_id uuid references public.facilities(id),
  schedule_id uuid references public.maintenance_schedules(id),
  title text not null check (char_length(btrim(title)) between 3 and 160),
  description text check (char_length(description) <= 2000),
  priority public.ticket_priority not null default 'medium',
  status public.ticket_status not null default 'open',
  assignee_id uuid references auth.users(id),
  vendor_id uuid references public.vendors(id),
  scheduled_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cost_estimate bigint check (cost_estimate >= 0),
  actual_cost bigint check (actual_cost >= 0),
  before_photo_paths text[] not null default '{}' check (cardinality(before_photo_paths) <= 5),
  after_photo_paths text[] not null default '{}' check (cardinality(after_photo_paths) <= 5),
  completion_note text check (char_length(completion_note) <= 1000),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id)
);
create index tickets_estate_status_idx on public.maintenance_tickets (estate_id, status, priority);
create index tickets_facility_idx on public.maintenance_tickets (facility_id);
create index tickets_schedule_idx on public.maintenance_tickets (schedule_id);
create index tickets_assignee_idx on public.maintenance_tickets (assignee_id) where status not in ('done','cancelled');
create index tickets_vendor_idx on public.maintenance_tickets (vendor_id);
create index tickets_created_by_idx on public.maintenance_tickets (created_by);
create unique index tickets_schedule_open_uidx on public.maintenance_tickets (schedule_id)
  where schedule_id is not null and status not in ('done','cancelled');
alter table public.reports
  add constraint reports_ticket_fk foreign key (maintenance_ticket_id) references public.maintenance_tickets(id);
alter table public.cash_transactions
  add constraint cash_tx_ticket_fk foreign key (maintenance_ticket_id) references public.maintenance_tickets(id);

create table public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  ticket_id uuid not null references public.maintenance_tickets(id),
  actor_id uuid references auth.users(id),
  from_status public.ticket_status,
  to_status public.ticket_status not null,
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index ticket_events_ticket_idx on public.ticket_events (ticket_id, created_at);
create index ticket_events_actor_idx on public.ticket_events (actor_id);
create index ticket_events_estate_idx on public.ticket_events (estate_id);

create trigger set_updated_at before update on public.maintenance_tickets
  for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.maintenance_tickets
  for each row execute function private.audit_row();

alter table public.maintenance_tickets enable row level security;
alter table public.ticket_events enable row level security;
revoke all on public.maintenance_tickets, public.ticket_events from public, anon, authenticated;
grant select on public.maintenance_tickets, public.ticket_events to authenticated;

create policy tickets_read on public.maintenance_tickets for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    (select private.is_board()) or ((select private.has_role('security')) and created_by = (select auth.uid()))
  ));
create policy ticket_events_read on public.ticket_events for select to authenticated
  using (estate_id = (select private.estate_id()) and exists (
    select 1 from public.maintenance_tickets t where t.id = ticket_id and t.estate_id = ticket_events.estate_id
  ));

-- A cash transaction may only reference a vendor or ticket of its own estate.
create function private.validate_cash_tx_links()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.vendor_id is not null and not exists (
    select 1 from public.vendors v where v.id = new.vendor_id and v.estate_id = new.estate_id
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  if new.maintenance_ticket_id is not null and not exists (
    select 1 from public.maintenance_tickets t
    where t.id = new.maintenance_ticket_id and t.estate_id = new.estate_id
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_cash_tx_links() from public, anon, authenticated;
create trigger validate_cash_tx_links before insert or update of vendor_id, maintenance_ticket_id
  on public.cash_transactions for each row execute function private.validate_cash_tx_links();

-- ---------------------------------------------------------------------------
-- Ticket photos (private "media" bucket: {estate}/tickets/{ticket}/{uuid}.{ext})
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function private.can_read_ticket_photo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_board() or exists (
    select 1 from public.maintenance_tickets t
    where t.estate_id = private.estate_id() and t.id::text = (storage.foldername(p_name))[3]
      and t.created_by = auth.uid() and private.has_role('security')
  )
$$;
revoke all on function private.can_read_ticket_photo(text) from public, anon, authenticated;
grant execute on function private.can_read_ticket_photo(text) to authenticated;

create policy ticket_media_read on storage.objects for select to authenticated
  using (
    bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] = 'tickets' and (select private.can_read_ticket_photo(name))
  );
create policy ticket_media_create on storage.objects for insert to authenticated
  with check (
    bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
    and name ~ '^[0-9a-f-]{36}/tickets/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and (select private.can_create_ticket())
  );
create policy ticket_media_cleanup on storage.objects for delete to authenticated
  using (
    bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
    and (storage.foldername(name))[2] = 'tickets' and owner_id = (select auth.uid())::text
    and not exists (
      select 1 from public.maintenance_tickets t where t.estate_id = (select private.estate_id())
        and (storage.objects.name = any(t.before_photo_paths) or storage.objects.name = any(t.after_photo_paths))
    )
  );

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create function private.ticket_photos_valid(p_estate uuid, p_ticket uuid, p_paths text[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_paths is not null and cardinality(p_paths) <= 5
    and (select count(distinct path) from unnest(p_paths) path) = cardinality(p_paths)
    and private.asset_photos_valid(p_estate || '/tickets/' || p_ticket || '/', p_paths)
$$;
revoke all on function private.ticket_photos_valid(uuid, uuid, text[]) from public, anon, authenticated;

create function private.board_user_ids(p_estate uuid, p_roles public.app_role[])
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct ur.user_id), '{}')
  from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
  where ur.estate_id = p_estate and ur.revoked_at is null and p.anonymized_at is null and ur.role = any(p_roles)
$$;
revoke all on function private.board_user_ids(uuid, public.app_role[]) from public, anon, authenticated;

create function public.list_maintenance_assignees()
returns table (user_id uuid, full_name text)
language sql stable security definer set search_path = ''
as $$
  select distinct p.id, p.full_name
  from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
  where ur.estate_id = (select private.estate_id()) and ur.revoked_at is null and p.anonymized_at is null
    and ur.role in ('super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security')
    and (select private.is_board())
  order by p.full_name, p.id
$$;

create function public.create_maintenance_ticket(
  p_id uuid, p_title text, p_description text, p_facility_id uuid, p_priority public.ticket_priority,
  p_assignee_id uuid default null, p_vendor_id uuid default null, p_cost_estimate bigint default null,
  p_before_photo_paths text[] default '{}'
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_title text := btrim(p_title);
  v_description text := nullif(btrim(p_description), '');
  v_paths text[] := coalesce(p_before_photo_paths, '{}');
  v_is_board boolean;
begin
  if v_estate is null or v_user is null or not private.can_create_ticket() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  v_is_board := private.aal2() and private.has_board_role_fresh();
  if p_id is null or char_length(v_title) not between 3 and 160 or char_length(v_description) > 2000
    or p_priority is null or p_cost_estimate < 0 then
    raise exception 'maintenance.invalid_input';
  end if;
  -- Guards do not manage the assignment, vendor or budget of a ticket.
  if not v_is_board and (p_assignee_id is not null or p_vendor_id is not null or p_cost_estimate is not null) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  if exists (select 1 from public.maintenance_tickets where id = p_id and estate_id = v_estate and created_by = v_user) then
    return p_id;
  end if;
  if not private.maintenance_refs_valid(v_estate, p_facility_id, p_vendor_id, p_assignee_id) then
    raise exception 'maintenance.invalid_reference';
  end if;
  if not private.ticket_photos_valid(v_estate, p_id, v_paths) then raise exception 'maintenance.invalid_photo'; end if;

  insert into public.maintenance_tickets (id, estate_id, facility_id, title, description, priority, assignee_id,
    vendor_id, cost_estimate, before_photo_paths, created_by)
  values (p_id, v_estate, p_facility_id, v_title, v_description, p_priority, p_assignee_id, p_vendor_id,
    p_cost_estimate, v_paths, v_user);
  insert into public.ticket_events (estate_id, ticket_id, actor_id, from_status, to_status)
  values (v_estate, p_id, v_user, null, 'open');

  if p_assignee_id is not null and p_assignee_id <> v_user then
    perform private.notify_users(v_estate, array[p_assignee_id], 'system', 'Tiket perawatan untuk Anda: ' || v_title,
      'Buka tiket untuk melihat rinciannya.', '/admin/maintenance/' || p_id, jsonb_build_object('ticket_id', p_id));
  end if;
  if not v_is_board then
    perform private.notify_users(v_estate, private.board_user_ids(v_estate, array['sekretaris','ketua_rw']::public.app_role[]),
      'system', 'Tiket perawatan baru dari security: ' || v_title, 'Buka tiket untuk menugaskan penanggung jawab.',
      '/admin/maintenance/' || p_id, jsonb_build_object('ticket_id', p_id));
  end if;
  return p_id;
end;
$$;

create function public.update_maintenance_ticket(
  p_ticket_id uuid, p_title text, p_description text, p_priority public.ticket_priority,
  p_facility_id uuid, p_assignee_id uuid, p_vendor_id uuid, p_cost_estimate bigint,
  p_scheduled_at timestamptz, p_before_photo_paths text[]
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_ticket public.maintenance_tickets%rowtype;
  v_title text := btrim(p_title);
  v_description text := nullif(btrim(p_description), '');
  v_paths text[] := coalesce(p_before_photo_paths, '{}');
begin
  select * into v_ticket from public.maintenance_tickets where estate_id = v_estate and id = p_ticket_id for update;
  if not found or not private.can_manage_ticket(v_ticket.assignee_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_ticket.status not in ('open','scheduled','in_progress') then raise exception 'maintenance.ticket_closed'; end if;
  if char_length(v_title) not between 3 and 160 or char_length(v_description) > 2000 or p_priority is null
    or p_cost_estimate < 0 or (v_ticket.status = 'scheduled' and p_scheduled_at is null) then
    raise exception 'maintenance.invalid_input';
  end if;
  if (p_facility_id is distinct from v_ticket.facility_id or p_vendor_id is distinct from v_ticket.vendor_id
      or p_assignee_id is distinct from v_ticket.assignee_id)
    and not private.maintenance_refs_valid(v_estate,
      case when p_facility_id is distinct from v_ticket.facility_id then p_facility_id end,
      case when p_vendor_id is distinct from v_ticket.vendor_id then p_vendor_id end,
      case when p_assignee_id is distinct from v_ticket.assignee_id then p_assignee_id end) then
    raise exception 'maintenance.invalid_reference';
  end if;
  if not private.ticket_photos_valid(v_estate, p_ticket_id, v_paths) then raise exception 'maintenance.invalid_photo'; end if;

  update public.maintenance_tickets set title = v_title, description = v_description, priority = p_priority,
    facility_id = p_facility_id, assignee_id = p_assignee_id, vendor_id = p_vendor_id,
    cost_estimate = p_cost_estimate, scheduled_at = p_scheduled_at, before_photo_paths = v_paths
  where estate_id = v_estate and id = p_ticket_id;

  if p_assignee_id is not null and p_assignee_id is distinct from v_ticket.assignee_id and p_assignee_id <> auth.uid() then
    perform private.notify_users(v_estate, array[p_assignee_id], 'system', 'Tiket perawatan untuk Anda: ' || v_title,
      'Buka tiket untuk melihat rinciannya.', '/admin/maintenance/' || p_ticket_id,
      jsonb_build_object('ticket_id', p_ticket_id));
  end if;
end;
$$;

create function public.update_ticket_status(
  p_ticket_id uuid, p_status public.ticket_status, p_note text,
  p_actual_cost bigint default null, p_after_photo_paths text[] default null, p_scheduled_at timestamptz default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_ticket public.maintenance_tickets%rowtype;
  v_report public.reports%rowtype;
  v_note text := nullif(btrim(p_note), '');
  v_scheduled timestamptz;
  v_cost bigint;
  v_after text[];
  v_label text;
begin
  select * into v_ticket from public.maintenance_tickets where estate_id = v_estate and id = p_ticket_id for update;
  if not found or not private.can_manage_ticket(v_ticket.assignee_id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_status is null or not (
    (v_ticket.status = 'open' and p_status in ('scheduled','in_progress','cancelled'))
    or (v_ticket.status = 'scheduled' and p_status in ('in_progress','cancelled'))
    or (v_ticket.status = 'in_progress' and p_status in ('done','cancelled'))
  ) then
    raise exception 'maintenance.invalid_status';
  end if;
  if char_length(v_note) > 1000 then raise exception 'maintenance.invalid_input'; end if;
  if v_note is null and p_status in ('done','cancelled') then raise exception 'maintenance.note_required'; end if;

  v_scheduled := coalesce(p_scheduled_at, v_ticket.scheduled_at);
  if p_status = 'scheduled' and v_scheduled is null then raise exception 'maintenance.schedule_required'; end if;
  v_cost := coalesce(p_actual_cost, v_ticket.actual_cost);
  if v_cost < 0 then raise exception 'maintenance.invalid_input'; end if;
  v_after := coalesce(p_after_photo_paths, v_ticket.after_photo_paths);
  if p_status = 'done' and not private.ticket_photos_valid(v_estate, p_ticket_id, v_after) then
    raise exception 'maintenance.invalid_photo';
  end if;

  update public.maintenance_tickets set status = p_status,
    scheduled_at = case when p_status = 'scheduled' then v_scheduled else scheduled_at end,
    started_at = case when p_status = 'in_progress' then now() else started_at end,
    completed_at = case when p_status = 'done' then now() else completed_at end,
    actual_cost = case when p_status = 'done' then v_cost else actual_cost end,
    after_photo_paths = case when p_status = 'done' then v_after else after_photo_paths end,
    completion_note = case when p_status = 'done' then v_note else completion_note end
  where estate_id = v_estate and id = p_ticket_id;
  insert into public.ticket_events (estate_id, ticket_id, actor_id, from_status, to_status, note)
  values (v_estate, p_ticket_id, auth.uid(), v_ticket.status, p_status, v_note);

  -- A routine schedule moves on to its next due date once its ticket is closed either way.
  if p_status in ('done','cancelled') and v_ticket.schedule_id is not null then
    update public.maintenance_schedules s
      set next_due_date = private.advance_due_date(s.next_due_date, s.interval,
        (now() at time zone coalesce((select e.timezone from public.estates e where e.id = s.estate_id), 'Asia/Jakarta'))::date)
      where s.id = v_ticket.schedule_id and s.estate_id = v_estate;
  end if;

  -- The linked resident report follows the ticket (06 §7).
  select * into v_report from public.reports
    where estate_id = v_estate and maintenance_ticket_id = p_ticket_id for update;
  if found then
    if p_status = 'in_progress' and v_report.status = 'new' then
      update public.reports set status = 'in_progress' where id = v_report.id and estate_id = v_estate;
      insert into public.report_events (estate_id, report_id, actor_id, from_status, to_status)
        values (v_estate, v_report.id, auth.uid(), 'new', 'in_progress');
      v_label := 'Diproses';
    elsif p_status = 'done' and v_report.status in ('new','in_progress') then
      update public.reports set status = 'resolved', resolution_note = v_note, resolved_at = now()
        where id = v_report.id and estate_id = v_estate;
      insert into public.report_events (estate_id, report_id, actor_id, from_status, to_status, note)
        values (v_estate, v_report.id, auth.uid(), v_report.status, 'resolved', v_note);
      v_label := 'Selesai';
    elsif p_status = 'cancelled' then
      -- Free the report so the staff can handle it directly; keep the reason as an internal note.
      update public.reports set maintenance_ticket_id = null where id = v_report.id and estate_id = v_estate;
      insert into public.report_comments (estate_id, report_id, author_id, body, is_internal)
        values (v_estate, v_report.id, auth.uid(), left('Tiket perawatan dibatalkan: ' || v_note, 1000), true);
    end if;
    if v_label is not null then
      perform private.notify_users(v_estate, array[v_report.reporter_id], 'report', 'Laporan Anda: ' || v_label,
        v_report.title, '/lapor/' || v_report.id,
        jsonb_build_object('report_id', v_report.id, 'status', case v_label when 'Selesai' then 'resolved' else 'in_progress' end));
    end if;
  end if;
end;
$$;

create function public.convert_report_to_ticket(
  p_report_id uuid, p_priority public.ticket_priority default 'medium', p_facility_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_report public.reports%rowtype;
  v_ticket uuid := gen_random_uuid();
begin
  select * into v_report from public.reports where estate_id = v_estate and id = p_report_id for update;
  if not found or not private.can_manage_report(v_report.rt_id, v_report.category) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_report.maintenance_ticket_id is not null or v_report.status not in ('new','in_progress') then
    raise exception 'maintenance.report_not_convertible';
  end if;
  if p_priority is null or not private.maintenance_refs_valid(v_estate, p_facility_id, null, null) then
    raise exception 'maintenance.invalid_reference';
  end if;

  insert into public.maintenance_tickets (id, estate_id, facility_id, title, description, priority, created_by)
  values (v_ticket, v_estate, p_facility_id, v_report.title,
    left(v_report.description || coalesce(E'\n\nLokasi: ' || v_report.location_text, ''), 2000), p_priority, v_user);
  insert into public.ticket_events (estate_id, ticket_id, actor_id, from_status, to_status, note)
  values (v_estate, v_ticket, v_user, null, 'open', 'Dibuat dari laporan warga');
  update public.reports set maintenance_ticket_id = v_ticket where id = v_report.id and estate_id = v_estate;
  return v_ticket;
end;
$$;

create function public.get_report_ticket(p_report_id uuid)
returns table (ticket_id uuid, title text, status public.ticket_status)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.title, t.status
  from public.reports r join public.maintenance_tickets t on t.id = r.maintenance_ticket_id and t.estate_id = r.estate_id
  where r.estate_id = (select private.estate_id()) and r.id = p_report_id
    and private.can_review_report(r.rt_id, r.category)
$$;

create function public.get_ticket_report(p_ticket_id uuid)
returns table (report_id uuid, title text, status public.report_status)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.title, r.status
  from public.reports r
  where r.estate_id = (select private.estate_id()) and r.maintenance_ticket_id = p_ticket_id
    and private.is_board() and private.can_review_report(r.rt_id, r.category)
$$;

-- Posts the ticket's actual cost as a cash expense through the regular cash RPC, so approval
-- thresholds, period locks and role checks of record_cash_transaction still apply.
create function public.record_ticket_expense(p_ticket_id uuid, p_cash_account_id uuid, p_category_id uuid)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_ticket public.maintenance_tickets%rowtype;
  v_vendor text;
  v_today date;
begin
  if v_estate is null or auth.uid() is null or not private.aal2()
    or not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;
  select * into v_ticket from public.maintenance_tickets where estate_id = v_estate and id = p_ticket_id for update;
  if not found then raise exception 'common.not_found'; end if;
  if v_ticket.status <> 'done' or coalesce(v_ticket.actual_cost, 0) <= 0 then
    raise exception 'maintenance.expense_unavailable';
  end if;
  if exists (
    select 1 from public.cash_transactions c
    where c.estate_id = v_estate and c.maintenance_ticket_id = p_ticket_id and c.direction = 'out'
      and c.status in ('posted','pending_approval')
  ) then
    raise exception 'maintenance.expense_exists';
  end if;
  select v.name into v_vendor from public.vendors v where v.id = v_ticket.vendor_id and v.estate_id = v_estate;
  select (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date into v_today
    from public.estates e where e.id = v_estate;

  return public.record_cash_transaction(p_cash_account_id, p_category_id, 'out', v_ticket.actual_cost, v_today,
    left('Perawatan: ' || v_ticket.title || coalesce(' (' || v_vendor || ')', ''), 500), '{}',
    v_ticket.vendor_id, v_ticket.id);
end;
$$;

revoke all on function private.ticket_photos_valid(uuid, uuid, text[]),
  public.list_maintenance_assignees(),
  public.create_maintenance_ticket(uuid, text, text, uuid, public.ticket_priority, uuid, uuid, bigint, text[]),
  public.update_maintenance_ticket(uuid, text, text, public.ticket_priority, uuid, uuid, uuid, bigint, timestamptz, text[]),
  public.update_ticket_status(uuid, public.ticket_status, text, bigint, text[], timestamptz),
  public.convert_report_to_ticket(uuid, public.ticket_priority, uuid),
  public.get_report_ticket(uuid), public.get_ticket_report(uuid),
  public.record_ticket_expense(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.list_maintenance_assignees(),
  public.create_maintenance_ticket(uuid, text, text, uuid, public.ticket_priority, uuid, uuid, bigint, text[]),
  public.update_maintenance_ticket(uuid, text, text, public.ticket_priority, uuid, uuid, uuid, bigint, timestamptz, text[]),
  public.update_ticket_status(uuid, public.ticket_status, text, bigint, text[], timestamptz),
  public.convert_report_to_ticket(uuid, public.ticket_priority, uuid),
  public.get_report_ticket(uuid), public.get_ticket_report(uuid),
  public.record_ticket_expense(uuid, uuid, uuid) to authenticated;
