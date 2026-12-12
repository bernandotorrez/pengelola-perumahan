create table public.reports (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid references public.units(id),
  rt_id uuid references public.rts(id),
  reporter_id uuid not null references auth.users(id),
  category public.report_category not null,
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  location_text text check (char_length(location_text) <= 200),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  visibility public.content_visibility not null default 'private',
  status public.report_status not null default 'new',
  assigned_to uuid references auth.users(id),
  maintenance_ticket_id uuid,
  resolution_note text,
  rejection_reason text,
  rating smallint check (rating between 1 and 5),
  rating_comment text check (char_length(rating_comment) <= 1000),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (category not in ('public_order','noise') or visibility = 'private')
);
create index reports_estate_status_created_idx on public.reports (estate_id, status, created_at desc, id desc);
create index reports_rt_status_idx on public.reports (estate_id, rt_id, status);
create index reports_reporter_idx on public.reports (estate_id, reporter_id, created_at desc, id desc);
create index reports_unit_idx on public.reports (unit_id);
create index reports_assigned_idx on public.reports (assigned_to) where assigned_to is not null;
create index reports_ticket_idx on public.reports (maintenance_ticket_id) where maintenance_ticket_id is not null;
create index reports_public_idx on public.reports (estate_id, created_at desc, id desc) where visibility = 'public';
create trigger set_updated_at before update on public.reports
  for each row execute function private.set_updated_at();

create table public.report_comments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  report_id uuid not null references public.reports(id),
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  is_internal boolean not null default false,
  created_at timestamptz not null default now()
);
create index report_comments_report_idx on public.report_comments (estate_id, report_id, created_at, id);
create index report_comments_author_idx on public.report_comments (author_id);

create table public.report_events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  report_id uuid not null references public.reports(id),
  actor_id uuid references auth.users(id),
  from_status public.report_status,
  to_status public.report_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index report_events_report_idx on public.report_events (estate_id, report_id, created_at, id);
create index report_events_actor_idx on public.report_events (actor_id);

create function private.can_manage_report(p_rt_id uuid, p_category public.report_category)
returns boolean
language sql stable
set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('sekretaris') or private.is_rt_head_of_fresh(p_rt_id)
    or (p_category = 'security' and private.has_role_fresh('koordinator_security'))
  )
$$;

create function private.can_review_report(p_rt_id uuid, p_category public.report_category)
returns boolean
language sql stable
set search_path = ''
as $$
  select private.can_manage_report(p_rt_id, p_category)
    or (p_category = 'security' and private.has_role_fresh('security'))
$$;

alter table public.reports enable row level security;
alter table public.report_comments enable row level security;
alter table public.report_events enable row level security;
revoke all on public.reports, public.report_comments, public.report_events from anon, authenticated;
-- A public report never gives direct access to the user's identity, unit, or staff notes.
grant select (id, estate_id, category, title, description, location_text, photo_paths, visibility, status, created_at, updated_at)
  on public.reports to authenticated;
grant select (id, estate_id, report_id, body, is_internal, created_at)
  on public.report_comments to authenticated;
grant select (id, estate_id, report_id, from_status, to_status, created_at)
  on public.report_events to authenticated;

create policy reports_read on public.reports for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    reporter_id = (select auth.uid()) or visibility = 'public' or private.can_review_report(rt_id, category)
  ));

create function private.can_read_report_comment(p_estate_id uuid, p_report_id uuid, p_internal boolean)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.reports r
    where r.id = p_report_id and r.estate_id = p_estate_id and p_estate_id = private.estate_id()
      and (private.can_manage_report(r.rt_id, r.category)
        or (not p_internal and (r.reporter_id = auth.uid() or r.visibility = 'public'
          or private.can_review_report(r.rt_id, r.category))))
  )
$$;
create policy report_comments_read on public.report_comments for select to authenticated
  using (estate_id = (select private.estate_id()) and private.can_read_report_comment(estate_id, report_id, is_internal));
create policy report_events_read on public.report_events for select to authenticated
  using (estate_id = (select private.estate_id()) and exists (
    select 1 from public.reports r where r.id = report_id and r.estate_id = report_events.estate_id
  ));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function private.is_report_upload_path(p_path text, p_estate uuid)
returns boolean
language sql immutable
set search_path = ''
as $$
  select split_part(p_path, '/', 1) = p_estate::text and p_path ~
    '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|webp)$'
$$;

create policy report_photo_read on storage.objects for select to authenticated using (
  bucket_id = 'report-photos' and split_part(name, '/', 1) = (select private.estate_id())::text
  and (owner_id = (select auth.uid())::text or exists (
    select 1 from public.reports r
    where r.estate_id = (select private.estate_id()) and r.id::text = split_part(name, '/', 2)
      and name = any(r.photo_paths)
  ))
);
create policy report_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'report-photos' and owner_id = (select auth.uid())::text
  and private.is_report_upload_path(name, (select private.estate_id()))
  and cardinality((select private.my_occupied_unit_ids())) > 0
);
create policy report_photo_remove_unattached on storage.objects for delete to authenticated using (
  bucket_id = 'report-photos' and split_part(name, '/', 1) = (select private.estate_id())::text
  and owner_id = (select auth.uid())::text and not exists (
    select 1 from public.reports r
    where r.estate_id = (select private.estate_id()) and r.id::text = split_part(name, '/', 2)
      and name = any(r.photo_paths)
  )
);

create function public.create_report(p_id uuid, p_unit_id uuid, p_category public.report_category,
  p_title text, p_description text, p_location text, p_visibility public.content_visibility, p_photo_paths text[])
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_rt uuid;
  v_targets uuid[];
  v_title text := btrim(p_title);
  v_description text := btrim(p_description);
  v_location text := nullif(btrim(p_location), '');
  v_paths text[] := coalesce(p_photo_paths, '{}');
begin
  select u.rt_id into v_rt from public.units u
  where u.id = p_unit_id and u.estate_id = v_estate and private.can_host_visitor_at(v_estate, u.id);
  if v_rt is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_id is null or p_category is null or v_title is null or char_length(v_title) not between 5 and 120
    or v_description is null or char_length(v_description) not between 1 and 2000
    or char_length(v_location) > 200 then
    raise exception 'reports.invalid_input';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  if exists (select 1 from public.reports where id = p_id and estate_id = v_estate and reporter_id = v_user) then
    return p_id;
  end if;

  if cardinality(v_paths) > 5 or (select count(distinct path) from unnest(v_paths) path) <> cardinality(v_paths)
    or exists (
      select 1 from unnest(v_paths) path
      where not private.is_report_upload_path(path, v_estate) or split_part(path, '/', 2) <> p_id::text
        or not exists (
          select 1 from storage.objects o where o.bucket_id = 'report-photos' and o.name = path
            and o.owner_id = v_user::text and (o.metadata ->> 'size')::bigint between 1 and 1048576
        )
    ) then
    raise exception 'reports.invalid_photo';
  end if;

  insert into public.reports (id, estate_id, unit_id, rt_id, reporter_id, category, title, description,
    location_text, photo_paths, visibility)
  values (p_id, v_estate, p_unit_id, v_rt, v_user, p_category, v_title, v_description,
    v_location, v_paths, case when p_category in ('public_order','noise') then 'private'::public.content_visibility
      else coalesce(p_visibility, 'private') end);
  insert into public.report_events (estate_id, report_id, actor_id, to_status)
  values (v_estate, p_id, v_user, 'new');

  select array_agg(distinct ur.user_id) into v_targets
  from public.user_roles ur join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
  where ur.estate_id = v_estate and ur.revoked_at is null and (
    (ur.role = 'ketua_rt' and ur.rt_id = v_rt) or (ur.role = 'koordinator_security' and p_category = 'security')
  );
  perform private.notify_users(v_estate, v_targets, 'report', 'Laporan baru: ' || v_title,
    'Buka laporan untuk melihat rinciannya.', '/admin/laporan/' || p_id,
    jsonb_build_object('report_id', p_id));
  return p_id;
end;
$$;

create function public.list_reports(p_scope text, p_id uuid default null, p_limit integer default 20,
  p_before timestamptz default null, p_before_id uuid default null, p_rt_id uuid default null,
  p_category public.report_category default null, p_status public.report_status default null)
returns table (id uuid, category public.report_category, title text, description text, location_text text,
  photo_paths text[], visibility public.content_visibility, status public.report_status, created_at timestamptz,
  reporter_name text, rt_id uuid, rt_name text, unit_label text, is_mine boolean, can_manage boolean,
  resolution_note text, rejection_reason text, rating smallint, rating_comment text, assigned_to uuid,
  assigned_name text)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.category, r.title, r.description, r.location_text, r.photo_paths, r.visibility, r.status, r.created_at,
    case when rights.mine or rights.review then p.full_name end,
    case when rights.mine or rights.review then r.rt_id end,
    case when rights.mine or rights.review then rt.name end,
    case when rights.mine or rights.review then u.label end,
    rights.mine, rights.manage,
    case when rights.mine or rights.review then r.resolution_note end,
    case when rights.mine or rights.review then r.rejection_reason end,
    case when rights.mine or rights.review then r.rating end,
    case when rights.mine or rights.review then r.rating_comment end,
    case when rights.mine or rights.review then r.assigned_to end,
    case when rights.mine or rights.review then a.full_name end
  from public.reports r
  cross join lateral (select r.reporter_id = auth.uid() as mine,
    private.can_review_report(r.rt_id, r.category) as review,
    private.can_manage_report(r.rt_id, r.category) as manage) rights
  left join public.profiles p on p.id = r.reporter_id and p.estate_id = r.estate_id
  left join public.profiles a on a.id = r.assigned_to and a.estate_id = r.estate_id
  left join public.rts rt on rt.id = r.rt_id and rt.estate_id = r.estate_id
  left join public.units u on u.id = r.unit_id and u.estate_id = r.estate_id
  where r.estate_id = (select private.estate_id()) and auth.uid() is not null
    and case p_scope
      when 'mine' then rights.mine
      when 'nearby' then r.visibility = 'public'
      when 'staff' then rights.review
      when 'detail' then r.id = p_id and (rights.mine or rights.review or r.visibility = 'public')
      else false
    end
    and (p_scope <> 'staff' or p_rt_id is null or r.rt_id = p_rt_id)
    and (p_category is null or r.category = p_category)
    and (p_status is null or r.status = p_status)
    and (p_before is null or (r.created_at, r.id) < (p_before, p_before_id))
  order by r.created_at desc, r.id desc
  limit least(greatest(coalesce(p_limit, 20), 1), 51)
$$;

create function public.add_report_comment(p_report_id uuid, p_body text, p_internal boolean default false)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_scope public.reports%rowtype;
  v_comment uuid;
  v_internal boolean := coalesce(p_internal, false);
begin
  select * into v_scope from public.reports where estate_id = v_estate and id = p_report_id;
  if not found or (not private.can_manage_report(v_scope.rt_id, v_scope.category)
    and (v_scope.reporter_id <> v_user or v_internal)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 1000 then
    raise exception 'reports.invalid_comment';
  end if;
  insert into public.report_comments (estate_id, report_id, author_id, body, is_internal)
    values (v_estate, p_report_id, v_user, btrim(p_body), v_internal) returning id into v_comment;
  return v_comment;
end;
$$;

revoke all on function private.can_manage_report(uuid, public.report_category),
  private.can_review_report(uuid, public.report_category), private.can_read_report_comment(uuid, uuid, boolean),
  private.is_report_upload_path(text, uuid),
  public.create_report(uuid, uuid, public.report_category, text, text, text, public.content_visibility, text[]),
  public.list_reports(text, uuid, integer, timestamptz, uuid, uuid, public.report_category, public.report_status),
  public.add_report_comment(uuid, text, boolean) from public, anon, authenticated;
grant execute on function private.can_review_report(uuid, public.report_category),
  private.can_manage_report(uuid, public.report_category), private.can_read_report_comment(uuid, uuid, boolean),
  private.is_report_upload_path(text, uuid),
  public.create_report(uuid, uuid, public.report_category, text, text, text, public.content_visibility, text[]),
  public.list_reports(text, uuid, integer, timestamptz, uuid, uuid, public.report_category, public.report_status),
  public.add_report_comment(uuid, text, boolean) to authenticated;
