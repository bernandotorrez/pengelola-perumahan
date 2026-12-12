create table public.event_series (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  kind public.event_kind not null check (kind = 'community_activity'),
  category public.event_category not null check (category <> 'meeting'),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description_md text,
  location text,
  start_time time not null,
  duration_minutes integer not null check (duration_minutes between 15 and 1440),
  frequency public.series_frequency not null,
  by_weekday smallint[],
  day_of_month smallint check (day_of_month between 1 and 28),
  week_of_month smallint check (week_of_month between 1 and 5),
  starts_on date not null,
  until_date date check (until_date >= starts_on),
  audience_type public.audience_type not null default 'all',
  audience_rt_ids uuid[] not null default '{}',
  audience_roles public.app_role[] not null default '{}',
  poster_path text,
  capacity integer check (capacity is null or (capacity > 0 and rsvp_enabled)),
  rsvp_enabled boolean not null default false,
  is_active boolean not null default true,
  generated_until date,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id),
  check (by_weekday is null or by_weekday <@ array[1,2,3,4,5,6,7]::smallint[]),
  check (case frequency
    when 'weekly' then coalesce(cardinality(by_weekday), 0) > 0
    when 'monthly_by_date' then day_of_month is not null
    when 'monthly_by_weekday' then week_of_month is not null and coalesce(cardinality(by_weekday), 0) = 1
  end)
);
create index event_series_active_idx on public.event_series (estate_id) where is_active;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  series_id uuid,
  kind public.event_kind not null,
  category public.event_category not null,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  description_md text,
  agenda jsonb not null default '[]' check (jsonb_typeof(agenda) = 'array'),
  location text,
  online_url text check (online_url is null or online_url ~* '^https?://[^/?#[:space:]@]+([/?#][^[:space:]]*)?$'),
  start_at timestamptz not null,
  end_at timestamptz not null check (end_at > start_at),
  audience_type public.audience_type not null default 'all',
  audience_rt_ids uuid[] not null default '{}',
  audience_roles public.app_role[] not null default '{}',
  poster_path text,
  capacity integer check (capacity is null or (capacity > 0 and rsvp_enabled)),
  rsvp_enabled boolean not null default false,
  status public.event_status not null default 'scheduled',
  cancel_reason text check (status <> 'cancelled' or nullif(btrim(cancel_reason), '') is not null),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id),
  foreign key (estate_id, series_id) references public.event_series(estate_id, id),
  check ((kind = 'board_meeting') = (category = 'meeting')),
  check (kind = 'board_meeting' or (online_url is null and agenda = '[]'))
);
create unique index events_series_start_uidx on public.events (series_id, start_at) where series_id is not null;
create index events_estate_kind_start_idx on public.events (estate_id, kind, start_at);
create index events_created_by_idx on public.events (created_by);
create index events_reminder_start_idx on public.events (start_at) where status = 'scheduled' and rsvp_enabled;

create table public.event_attendees (
  event_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  invited boolean not null default false,
  rsvp public.rsvp_status,
  rsvp_at timestamptz,
  attended boolean,
  checked_in_at timestamptz,
  primary key (event_id, user_id),
  foreign key (estate_id, event_id) references public.events(estate_id, id) on delete cascade
);
create index event_attendees_user_idx on public.event_attendees (user_id);
create index event_attendees_confirmed_idx on public.event_attendees (event_id) where rsvp = 'yes';

alter table public.event_series enable row level security;
alter table public.event_series force row level security;
alter table public.events enable row level security;
alter table public.events force row level security;
alter table public.event_attendees enable row level security;
alter table public.event_attendees force row level security;
revoke all on public.event_series, public.events, public.event_attendees from anon, authenticated;
grant select on public.event_series, public.events, public.event_attendees to authenticated;
grant insert (id, estate_id, kind, category, title, description_md, location, start_time, duration_minutes,
  frequency, by_weekday, day_of_month, week_of_month, starts_on, until_date, audience_type, audience_rt_ids,
  audience_roles, poster_path, capacity, rsvp_enabled) on public.event_series to authenticated;
grant update (category, title, description_md, location, start_time, duration_minutes, frequency, by_weekday,
  day_of_month, week_of_month, starts_on, until_date, audience_type, audience_rt_ids, audience_roles,
  poster_path, capacity, rsvp_enabled, is_active) on public.event_series to authenticated;
grant insert (id, estate_id, kind, category, title, description_md, agenda, location, online_url, start_at, end_at,
  audience_type, audience_rt_ids, audience_roles, poster_path, capacity, rsvp_enabled) on public.events to authenticated;
grant update (category, title, description_md, agenda, location, online_url, start_at, end_at, audience_type,
  audience_rt_ids, audience_roles, poster_path, capacity, rsvp_enabled, status, cancel_reason) on public.events to authenticated;

create function private.can_create_event(p_kind public.event_kind, p_type public.audience_type, p_rts uuid[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.aal2() and p_kind = 'community_activity' and (
    private.has_any_role(array['sekretaris', 'ketua_rw', 'super_admin'])
    or (private.has_role('ketua_rt') and p_type = 'rts' and cardinality(p_rts) > 0 and p_rts <@ private.rt_scopes())
  )
$$;

create function private.can_read_event(
  p_estate uuid, p_id uuid, p_kind public.event_kind, p_type public.audience_type,
  p_rts uuid[], p_roles public.app_role[]
)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_estate = private.estate_id() and (
    (p_kind = 'community_activity'
      and private.has_any_role(array['warga', 'security', 'sekretaris', 'ketua_rw', 'super_admin', 'ketua_rt', 'bendahara', 'koordinator_security'])
      and (private.in_audience(p_type, p_rts, '{}'::uuid[], p_roles)
           or private.can_create_event(p_kind, p_type, p_rts)))
    or (p_kind = 'board_meeting' and (
      (private.is_board() and private.aal2())
      or exists (select 1 from public.event_attendees a where a.event_id = p_id and a.estate_id = p_estate
        and a.user_id = auth.uid() and a.invited)
    ))
  )
$$;

create function private.can_edit_event(p_author uuid, p_kind public.event_kind, p_type public.audience_type, p_rts uuid[])
returns boolean language sql stable security definer set search_path = ''
as $$
  select (p_author = auth.uid() or private.has_role('sekretaris'))
    and private.can_create_event(p_kind, p_type, p_rts)
$$;

create policy events_select on public.events for select to authenticated
  using (private.can_read_event(estate_id, id, kind, audience_type, audience_rt_ids, audience_roles));
create policy events_insert on public.events for insert to authenticated
  with check (estate_id = (select private.estate_id()) and private.can_create_event(kind, audience_type, audience_rt_ids));
create policy events_update on public.events for update to authenticated
  using (estate_id = (select private.estate_id()) and private.can_edit_event(created_by, kind, audience_type, audience_rt_ids))
  with check (estate_id = (select private.estate_id()) and private.can_edit_event(created_by, kind, audience_type, audience_rt_ids));

create policy event_series_select on public.event_series for select to authenticated
  using (private.can_read_event(estate_id, id, kind, audience_type, audience_rt_ids, audience_roles));
create policy event_series_insert on public.event_series for insert to authenticated
  with check (estate_id = (select private.estate_id()) and private.can_create_event(kind, audience_type, audience_rt_ids));
create policy event_series_update on public.event_series for update to authenticated
  using (estate_id = (select private.estate_id()) and private.can_edit_event(created_by, kind, audience_type, audience_rt_ids))
  with check (estate_id = (select private.estate_id()) and private.can_edit_event(created_by, kind, audience_type, audience_rt_ids));

create policy event_attendees_select on public.event_attendees for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    user_id = (select auth.uid()) or ((select private.is_board()) and (select private.aal2()))
  ));

create function private.validate_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_poster_entity uuid;
begin
  if new.audience_type not in ('all', 'rts') or cardinality(new.audience_roles) > 0
    or ((new.audience_type = 'rts') <> (cardinality(new.audience_rt_ids) > 0))
    or exists (select 1 from unnest(new.audience_rt_ids) r(id) where not exists (
      select 1 from public.rts where estate_id = new.estate_id and id = r.id
    ))
  then
    raise exception 'invalid_event_audience' using errcode = '23514';
  end if;

  v_poster_entity := new.id;
  if tg_table_name = 'events' then
    v_poster_entity := coalesce(new.series_id, new.id);
    if tg_op = 'UPDATE' and new.capacity is distinct from old.capacity and new.capacity < (
      select count(*) from public.event_attendees
      where event_id = new.id and estate_id = new.estate_id and rsvp = 'yes'
    ) then
      raise exception 'event_capacity_below_rsvps' using errcode = '23514';
    end if;
  end if;
  if new.poster_path is not null and new.poster_path !~ (
    '^' || new.estate_id || '/events/(' || v_poster_entity || '|' || new.id || ')/[a-f0-9-]+\.(jpeg|jpg|png|webp)$'
  ) then
    raise exception 'invalid_event_poster' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger validate_event before insert or update on public.events
  for each row execute function private.validate_event();
create trigger validate_event before insert or update on public.event_series
  for each row execute function private.validate_event();
create trigger set_updated_at before update on public.events for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.event_series for each row execute function private.set_updated_at();

create function public.rsvp_event(p_event_id uuid, p_status public.rsvp_status)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_series_id uuid;
  v_user uuid := auth.uid();
  v_estate uuid := private.estate_id();
begin
  if v_user is null or p_status is null then
    raise exception 'rsvp_unavailable' using errcode = '42501';
  end if;
  select series_id into v_series_id from public.events where id = p_event_id and estate_id = v_estate;
  if v_series_id is not null then
    perform from public.event_series where id = v_series_id and estate_id = v_estate for update;
  end if;
  select * into v_event from public.events where id = p_event_id and estate_id = v_estate for update;
  if not found or not v_event.rsvp_enabled or v_event.status <> 'scheduled' or v_event.start_at <= now()
    or not private.can_read_event(v_estate, p_event_id, v_event.kind, v_event.audience_type, v_event.audience_rt_ids, v_event.audience_roles)
    or (v_event.kind = 'community_activity' and not private.in_audience(
      v_event.audience_type, v_event.audience_rt_ids, '{}'::uuid[], v_event.audience_roles
    ))
    or (v_event.kind = 'board_meeting' and not exists (
      select 1 from public.event_attendees where event_id = p_event_id and estate_id = v_estate and user_id = v_user and invited
    ))
  then
    raise exception 'rsvp_unavailable' using errcode = '42501';
  end if;

  if p_status = 'yes' and v_event.capacity is not null and (
    select count(*) from public.event_attendees
    where event_id = p_event_id and estate_id = v_estate and user_id <> v_user and rsvp = 'yes'
  ) >= v_event.capacity then
    raise exception 'event_full';
  end if;

  insert into public.event_attendees (event_id, user_id, estate_id, rsvp, rsvp_at)
  values (p_event_id, v_user, v_estate, p_status, now())
  on conflict (event_id, user_id) do update set rsvp = excluded.rsvp, rsvp_at = excluded.rsvp_at;
end;
$$;

create function public.get_event_rsvp_count(p_event_id uuid)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(a.user_id)::integer from public.events e
  left join public.event_attendees a on a.event_id = e.id and a.estate_id = e.estate_id and a.rsvp = 'yes'
  where e.id = p_event_id and e.estate_id = private.estate_id()
    and private.can_read_event(e.estate_id, e.id, e.kind, e.audience_type, e.audience_rt_ids, e.audience_roles)
$$;

revoke all on function public.rsvp_event(uuid, public.rsvp_status), public.get_event_rsvp_count(uuid) from public, anon;
grant execute on function public.rsvp_event(uuid, public.rsvp_status), public.get_event_rsvp_count(uuid) to authenticated;

create function private.generate_event_series(p_series_id uuid, p_apply_edits boolean default false)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_series public.event_series;
  v_timezone text;
  v_local_today date;
  v_until date;
  v_starts timestamptz[];
  v_changed integer;
begin
  select * into v_series from public.event_series where id = p_series_id for update;
  if not found then return 0; end if;
  select timezone into v_timezone from public.estates where id = v_series.estate_id;
  v_local_today := (now() at time zone v_timezone)::date;
  v_until := least(v_local_today + 90, v_series.until_date);
  select coalesce(array_agg((days.day + v_series.start_time) at time zone v_timezone), '{}')
  into v_starts
  from (
    select greatest(v_series.starts_on, v_local_today) + n as day
    from generate_series(0, v_until - greatest(v_series.starts_on, v_local_today)) n
  ) days
  where v_series.is_active
    and (days.day + v_series.start_time) at time zone v_timezone > now()
    and case v_series.frequency
      when 'weekly' then extract(isodow from days.day)::smallint = any(v_series.by_weekday)
      when 'monthly_by_date' then extract(day from days.day) = v_series.day_of_month
      when 'monthly_by_weekday' then extract(isodow from days.day)::smallint = any(v_series.by_weekday)
        and case when v_series.week_of_month = 5 then
          extract(month from days.day + 7) <> extract(month from days.day)
        else (extract(day from days.day)::integer - 1) / 7 + 1 = v_series.week_of_month end
    end;

  if p_apply_edits then
    update public.events e set status = 'cancelled', cancel_reason = 'series_rescheduled'
    where e.estate_id = v_series.estate_id and e.series_id = p_series_id and e.start_at > now()
      and e.status = 'scheduled' and not (e.start_at = any(v_starts))
      and not exists (select 1 from public.event_attendees a where a.event_id = e.id and a.estate_id = e.estate_id and a.rsvp is not null);
  end if;

  insert into public.events as e (
    estate_id, series_id, kind, category, title, description_md, location, start_at, end_at,
    audience_type, audience_rt_ids, audience_roles, poster_path, capacity, rsvp_enabled, created_by
  )
  select v_series.estate_id, p_series_id, v_series.kind, v_series.category, v_series.title, v_series.description_md,
    v_series.location, s.at, s.at + make_interval(mins => v_series.duration_minutes),
    v_series.audience_type, v_series.audience_rt_ids, v_series.audience_roles, v_series.poster_path, v_series.capacity,
    v_series.rsvp_enabled, v_series.created_by
  from unnest(v_starts) s(at)
  on conflict (series_id, start_at) where series_id is not null do update
    set category = excluded.category, title = excluded.title, description_md = excluded.description_md,
        location = excluded.location, end_at = excluded.end_at, audience_type = excluded.audience_type,
        audience_rt_ids = excluded.audience_rt_ids, audience_roles = excluded.audience_roles,
        poster_path = excluded.poster_path, capacity = excluded.capacity, rsvp_enabled = excluded.rsvp_enabled,
        status = 'scheduled', cancel_reason = null
    where p_apply_edits and e.estate_id = v_series.estate_id
      and (e.status = 'scheduled' or (e.status = 'cancelled' and e.cancel_reason = 'series_rescheduled'))
      and not exists (select 1 from public.event_attendees a where a.event_id = e.id and a.estate_id = e.estate_id and a.rsvp is not null);

  get diagnostics v_changed = row_count;
  update public.event_series set generated_until = v_until
    where id = p_series_id and estate_id = v_series.estate_id and generated_until is distinct from v_until;
  return v_changed;
end;
$$;

create function private.event_series_refresh()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.generate_event_series(new.id, tg_op = 'UPDATE');
  return null;
end;
$$;

create trigger event_series_refresh after insert or update of category, title, description_md, location, start_time,
  duration_minutes, frequency, by_weekday, day_of_month, week_of_month, starts_on, until_date, audience_type,
  audience_rt_ids, audience_roles, poster_path, capacity, rsvp_enabled, is_active on public.event_series
  for each row execute function private.event_series_refresh();

create function public.generate_series_events(p_series_id uuid default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_series record;
  v_total integer := 0;
begin
  if auth.uid() is not null and (not private.aal2() or p_series_id is null or not exists (
    select 1 from public.event_series where id = p_series_id and estate_id = private.estate_id()
      and created_by = auth.uid() and private.can_create_event(kind, audience_type, audience_rt_ids)
  )) then
    raise exception 'series_refresh_forbidden' using errcode = '42501';
  end if;
  if auth.uid() is null and current_setting('role', true) in ('anon', 'authenticated') then
    raise exception 'series_refresh_forbidden' using errcode = '42501';
  end if;
  for v_series in select id from public.event_series where is_active and (p_series_id is null or id = p_series_id)
  loop
    v_total := v_total + private.generate_event_series(v_series.id);
  end loop;
  return v_total;
end;
$$;

revoke all on function public.generate_series_events(uuid) from public, anon;
grant execute on function public.generate_series_events(uuid) to authenticated, service_role;

create function private.event_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_event record;
  v_users uuid[];
  v_count integer := 0;
begin
  for v_event in
    select e.id, e.estate_id, e.title, e.start_at, e.kind, x.timezone, reminder.kind as reminder_kind
    from public.events e join public.estates x on x.id = e.estate_id
    cross join (values ('event_day', interval '24 hours'), ('event_hour', interval '1 hour')) reminder(kind, delay)
    where e.status = 'scheduled' and e.rsvp_enabled and e.start_at > now()
      and e.start_at <= now() + reminder.delay and e.start_at > now() + reminder.delay - interval '15 minutes'
      and (e.kind = 'board_meeting' or reminder.kind = 'event_day')
  loop
    with sent as (
      insert into private.sent_reminders (entity_id, user_id, kind)
      select v_event.id, a.user_id, v_event.reminder_kind
      from public.event_attendees a join public.profiles p on p.id = a.user_id and p.estate_id = a.estate_id
      where a.event_id = v_event.id and a.estate_id = v_event.estate_id
        and (a.rsvp = 'yes' or (v_event.kind = 'board_meeting' and a.invited and a.rsvp is distinct from 'no'))
      on conflict do nothing returning user_id
    )
    select array_agg(user_id) into v_users from sent;

    v_count := v_count + private.notify_users(v_event.estate_id, v_users, 'event',
      case when v_event.reminder_kind = 'event_hour' then 'Rapat mulai dalam 1 jam' else 'Pengingat kegiatan besok' end,
      v_event.title || ' · ' || to_char(v_event.start_at at time zone v_event.timezone, 'DD/MM HH24:MI'),
      '/kegiatan/' || v_event.id, jsonb_build_object('event_id', v_event.id));
  end loop;
  return v_count;
end;
$$;

revoke all on function private.generate_event_series(uuid, boolean), private.event_series_refresh(), private.validate_event(),
  private.event_reminders() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy event_posters_read on storage.objects for select to authenticated using (
  bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and (storage.foldername(name))[2] = 'events'
  and (
    owner_id = (select auth.uid())::text
    or exists (select 1 from public.events where estate_id = (select private.estate_id()) and poster_path = name)
    or exists (select 1 from public.event_series where estate_id = (select private.estate_id()) and poster_path = name)
  )
);

create policy event_posters_write on storage.objects for insert to authenticated with check (
  bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and (storage.foldername(name))[2] = 'events' and cardinality(storage.foldername(name)) = 3
  and (storage.foldername(name))[3] ~ '^[a-f0-9-]{36}$'
  and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp')
  and (select private.aal2())
  and (select private.has_any_role(array['sekretaris', 'super_admin', 'ketua_rw', 'ketua_rt']))
);

create policy event_posters_cleanup on storage.objects for delete to authenticated using (
  bucket_id = 'media' and (storage.foldername(name))[1] = (select private.estate_id())::text
  and (storage.foldername(name))[2] = 'events' and owner_id = (select auth.uid())::text
  and not exists (select 1 from public.events where estate_id = (select private.estate_id()) and poster_path = name)
  and not exists (select 1 from public.event_series where estate_id = (select private.estate_id()) and poster_path = name)
);

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('generate_series_events', '0 19 * * *', 'select public.generate_series_events()');
    perform cron.schedule('event_reminders', '*/15 * * * *', 'select private.event_reminders()');
  end if;
end;
$$;
