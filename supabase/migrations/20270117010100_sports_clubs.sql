-- Migration 20270117010100: sports clubs (klub olahraga) for the community calendar.
-- A resident joins a club by themselves; the board creates the clubs and posts their activities as ordinary
-- community events (events.club_id). A club's activity is visible only to its members (and the board), shows
-- in the same calendar, and sends a push to the members when it is posted, a reminder the day before and an
-- hour before, and a notice if it is cancelled.
-- Copies the latest definitions of rsvp_event / get_event_rsvp_count (20261212000600) and
-- notify_community_event_created (20270109060100).

-- 1. Clubs and members
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(btrim(name)) between 3 and 80),
  sport text check (sport is null or char_length(btrim(sport)) between 2 and 40),
  description text check (description is null or char_length(description) <= 500),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id)
);
create unique index clubs_estate_name_uidx on public.clubs (estate_id, lower(btrim(name))) where is_active;
create index clubs_created_by_idx on public.clubs (created_by);

create table public.club_members (
  club_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id),
  foreign key (estate_id, club_id) references public.clubs(estate_id, id) on delete cascade
);
create index club_members_user_idx on public.club_members (user_id);
create index club_members_estate_idx on public.club_members (estate_id);

alter table public.clubs enable row level security;
alter table public.clubs force row level security;
alter table public.club_members enable row level security;
alter table public.club_members force row level security;
revoke all on public.clubs, public.club_members from anon, authenticated;
grant select on public.clubs, public.club_members to authenticated;
grant insert (id, estate_id, name, sport, description) on public.clubs to authenticated;
grant update (name, sport, description, is_active) on public.clubs to authenticated;

create function private.can_manage_clubs()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.aal2() and private.has_any_role(array['sekretaris', 'ketua_rw', 'super_admin']) $$;

-- Members and the board that runs the clubs may see a club's activities.
create function private.can_see_club(p_estate uuid, p_club uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_estate = private.estate_id() and (
    exists (select 1 from public.club_members m where m.estate_id = p_estate and m.club_id = p_club and m.user_id = auth.uid())
    or private.has_any_role(array['sekretaris', 'ketua_rw', 'super_admin'])
  )
$$;
grant execute on function private.can_manage_clubs(), private.can_see_club(uuid, uuid) to authenticated;

create policy clubs_select on public.clubs for select to authenticated
  using (estate_id = (select private.estate_id())
    and (select private.has_any_role(array['warga', 'security', 'sekretaris', 'ketua_rw', 'super_admin', 'ketua_rt', 'bendahara', 'koordinator_security']))
    and (is_active or (select private.is_board())));
create policy clubs_insert on public.clubs for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.can_manage_clubs()));
create policy clubs_update on public.clubs for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.can_manage_clubs()))
  with check (estate_id = (select private.estate_id()) and (select private.can_manage_clubs()));

create policy club_members_select on public.club_members for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    user_id = (select auth.uid()) or ((select private.is_board()) and (select private.aal2()))
  ));

create trigger set_updated_at before update on public.clubs for each row execute function private.set_updated_at();
create trigger audit after insert or update on public.clubs for each row execute function private.audit_row();

-- 2. A club's activity is an ordinary event that carries the club
alter table public.events add column club_id uuid;
alter table public.event_series add column club_id uuid;
alter table public.events add constraint events_club_fk
  foreign key (estate_id, club_id) references public.clubs(estate_id, id);
alter table public.event_series add constraint event_series_club_fk
  foreign key (estate_id, club_id) references public.clubs(estate_id, id);
create index events_club_start_idx on public.events (club_id, start_at) where club_id is not null;
create index event_series_club_idx on public.event_series (club_id) where club_id is not null;
-- The club is chosen when the activity is created and never moved (not in the update grant).
grant insert (club_id) on public.events, public.event_series to authenticated;

create function private.event_club_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_table_name = 'events' then
    -- Not one condition with "and": plpgsql may evaluate both sides, and event_series has no series_id.
    if new.series_id is not null then
      new.club_id := (select s.club_id from public.event_series s where s.id = new.series_id and s.estate_id = new.estate_id);
    end if;
  end if;
  if tg_op = 'UPDATE' and new.club_id is distinct from old.club_id then
    raise exception 'club_immutable' using errcode = '23514';
  end if;
  if new.club_id is not null then
    if new.audience_type <> 'all' then
      raise exception 'invalid_event_audience' using errcode = '23514';
    end if;
    if tg_op = 'INSERT' and not exists (
      select 1 from public.clubs c where c.id = new.club_id and c.estate_id = new.estate_id and c.is_active
    ) then
      raise exception 'club_unavailable' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.event_club_guard() from public, anon, authenticated;
create trigger event_club_guard before insert or update on public.events
  for each row execute function private.event_club_guard();
create trigger event_club_guard before insert or update on public.event_series
  for each row execute function private.event_club_guard();

-- Restrictive: whatever else lets someone read an event, a club's activity is for its members and the board.
create policy events_club_scope on public.events as restrictive for select to authenticated
  using (club_id is null or (select private.can_see_club(estate_id, club_id)));
create policy event_series_club_scope on public.event_series as restrictive for select to authenticated
  using (club_id is null or (select private.can_see_club(estate_id, club_id)));

-- 3. RSVP and its count follow the same rule
create or replace function public.rsvp_event(p_event_id uuid, p_status public.rsvp_status)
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
  if not found
    or (v_event.club_id is not null and not private.can_see_club(v_estate, v_event.club_id))
    or not v_event.rsvp_enabled or v_event.status <> 'scheduled' or v_event.start_at <= now()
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

create or replace function public.get_event_rsvp_count(p_event_id uuid)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(a.user_id)::integer from public.events e
  left join public.event_attendees a on a.event_id = e.id and a.estate_id = e.estate_id and a.rsvp = 'yes'
  where e.id = p_event_id and e.estate_id = private.estate_id()
    and private.can_read_event(e.estate_id, e.id, e.kind, e.audience_type, e.audience_rt_ids, e.audience_roles)
    and (e.club_id is null or private.can_see_club(e.estate_id, e.club_id))
$$;


-- 4. A new club activity pushes to the members only
create or replace function private.notify_community_event_created()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_timezone text;
  v_users uuid[];
  v_club_name text;
begin
  if tg_table_name = 'event_series' then
    -- The event_series_refresh trigger has already generated the first occurrences.
    select e.* into v_event from public.events e
    where e.estate_id = new.estate_id and e.series_id = new.id
      and e.status = 'scheduled' and e.start_at >= now()
    order by e.start_at, e.id limit 1;
    if not found then return null; end if;
  else
    v_event := new;
  end if;

  select timezone into v_timezone from public.estates
  where id = v_event.estate_id and is_active;
  if not found then return null; end if;

  if v_event.club_id is not null then
    -- A club's event is only for its members.
    select c.name into v_club_name from public.clubs c where c.id = v_event.club_id and c.estate_id = v_event.estate_id;
    select array_agg(distinct m.user_id) into v_users
    from public.club_members m
    join public.profiles p on p.id = m.user_id and p.estate_id = m.estate_id and p.anonymized_at is null
    where m.estate_id = v_event.estate_id and m.club_id = v_event.club_id;
  else
    select array_agg(distinct p.id) into v_users
    from public.profiles p
    join public.residents r on r.estate_id = p.estate_id and r.user_id = p.id and r.is_active
    join public.households h on h.estate_id = r.estate_id and h.id = r.household_id and h.status = 'verified'
    join public.units u on u.estate_id = h.estate_id and u.id = h.unit_id
    where p.estate_id = v_event.estate_id and p.anonymized_at is null
      and (v_event.audience_type = 'all' or (
        v_event.audience_type = 'rts' and u.rt_id = any(v_event.audience_rt_ids)
      ));
  end if;

  perform private.notify_users(v_event.estate_id, v_users, 'event',
    case when v_event.club_id is not null then 'Kegiatan klub ' || coalesce(v_club_name, '')
         when v_event.series_id is null then 'Kegiatan warga baru' else 'Kegiatan rutin baru' end,
    v_event.title || ' · ' || to_char(v_event.start_at at time zone coalesce(v_timezone, 'Asia/Jakarta'), 'DD/MM HH24:MI'),
    '/kegiatan/' || v_event.id, jsonb_build_object('event_id', v_event.id));
  return null;
end;
$$;

-- 5. What residents and the board do with clubs
create function public.list_clubs()
returns table (
  id uuid, name text, sport text, description text, is_active boolean,
  member_count integer, is_member boolean, next_event_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name, c.sport, c.description, c.is_active,
         (select count(*)::integer from public.club_members m where m.estate_id = c.estate_id and m.club_id = c.id),
         exists (select 1 from public.club_members m where m.estate_id = c.estate_id and m.club_id = c.id and m.user_id = auth.uid()),
         (select min(e.start_at) from public.events e
           where e.estate_id = c.estate_id and e.club_id = c.id and e.status = 'scheduled' and e.start_at > now())
  from public.clubs c
  where c.estate_id = private.estate_id()
    and private.has_any_role(array['warga', 'security', 'sekretaris', 'ketua_rw', 'super_admin', 'ketua_rt', 'bendahara', 'koordinator_security'])
    and (c.is_active or private.is_board())
  order by c.is_active desc, c.name, c.id
$$;

create function public.join_club(p_club_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_uid uuid := auth.uid();
begin
  if v_estate is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.clubs where id = p_club_id and estate_id = v_estate and is_active) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  -- Only someone living in a verified household joins; the same people receive resident notices.
  if not exists (
    select 1 from public.residents r
    join public.households h on h.estate_id = r.estate_id and h.id = r.household_id and h.status = 'verified'
    where r.estate_id = v_estate and r.user_id = v_uid and r.is_active
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  insert into public.club_members (club_id, user_id, estate_id) values (p_club_id, v_uid, v_estate)
  on conflict (club_id, user_id) do nothing;
end;
$$;

create function public.leave_club(p_club_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if private.estate_id() is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  delete from public.club_members
  where club_id = p_club_id and user_id = auth.uid() and estate_id = private.estate_id();
end;
$$;

create function public.list_club_members(p_club_id uuid)
returns table (user_id uuid, full_name text, joined_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.can_manage_clubs() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return query
  select m.user_id, p.full_name, m.joined_at
  from public.club_members m
  join public.profiles p on p.id = m.user_id and p.estate_id = m.estate_id
  where m.club_id = p_club_id and m.estate_id = private.estate_id() and p.anonymized_at is null
  order by p.full_name, m.user_id;
end;
$$;

create function public.remove_club_member(p_club_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not private.can_manage_clubs() then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  delete from public.club_members
  where club_id = p_club_id and user_id = p_user_id and estate_id = private.estate_id();
end;
$$;

revoke all on function public.list_clubs(), public.join_club(uuid), public.leave_club(uuid),
  public.list_club_members(uuid), public.remove_club_member(uuid, uuid), public.rsvp_event(uuid, public.rsvp_status),
  public.get_event_rsvp_count(uuid) from public, anon;
grant execute on function public.list_clubs(), public.join_club(uuid), public.leave_club(uuid),
  public.list_club_members(uuid), public.remove_club_member(uuid, uuid), public.rsvp_event(uuid, public.rsvp_status),
  public.get_event_rsvp_count(uuid) to authenticated;

-- 6. A cancelled club activity tells its members. A series that only reshuffled its dates stays quiet.
create function private.notify_club_event_cancelled()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_timezone text;
  v_club_name text;
  v_users uuid[];
begin
  select timezone into v_timezone from public.estates where id = new.estate_id and is_active;
  if not found then return null; end if;
  select name into v_club_name from public.clubs where id = new.club_id and estate_id = new.estate_id;
  select array_agg(distinct m.user_id) into v_users
  from public.club_members m
  join public.profiles p on p.id = m.user_id and p.estate_id = m.estate_id and p.anonymized_at is null
  where m.estate_id = new.estate_id and m.club_id = new.club_id;
  perform private.notify_users(new.estate_id, v_users, 'event',
    'Kegiatan klub ' || coalesce(v_club_name, '') || ' dibatalkan',
    new.title || ' · ' || to_char(new.start_at at time zone coalesce(v_timezone, 'Asia/Jakarta'), 'DD/MM HH24:MI'),
    '/kegiatan/' || new.id, jsonb_build_object('event_id', new.id));
  return null;
end;
$$;
revoke all on function private.notify_club_event_cancelled() from public, anon, authenticated;
create trigger event_club_cancelled after update of status on public.events
for each row when (new.club_id is not null and old.status = 'scheduled' and new.status = 'cancelled'
  and new.cancel_reason is distinct from 'series_rescheduled' and new.start_at > now())
execute function private.notify_club_event_cancelled();

-- 7. Reminders for every member, not only those who tapped "ikut". The reminder key is shared with
-- private.event_reminders, so someone who is in both lists is reminded once.
create function private.club_event_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_event record;
  v_users uuid[];
  v_count integer := 0;
begin
  for v_event in
    select e.id, e.estate_id, e.club_id, e.title, e.start_at, x.timezone, c.name as club_name, reminder.kind as reminder_kind
    from public.events e
    join public.estates x on x.id = e.estate_id and x.is_active
    join public.clubs c on c.id = e.club_id and c.estate_id = e.estate_id
    cross join (values ('event_day', interval '24 hours'), ('event_hour', interval '1 hour')) reminder(kind, delay)
    where e.club_id is not null and e.status = 'scheduled' and e.start_at > now()
      and e.start_at <= now() + reminder.delay and e.start_at > now() + reminder.delay - interval '15 minutes'
  loop
    begin
      with sent as (
        insert into private.sent_reminders (entity_id, user_id, kind)
        select v_event.id, m.user_id, v_event.reminder_kind
        from public.club_members m
        join public.profiles p on p.id = m.user_id and p.estate_id = m.estate_id and p.anonymized_at is null
        left join public.event_attendees a on a.event_id = v_event.id and a.estate_id = m.estate_id and a.user_id = m.user_id
        where m.club_id = v_event.club_id and m.estate_id = v_event.estate_id and a.rsvp is distinct from 'no'
        on conflict do nothing returning user_id
      )
      select array_agg(user_id) into v_users from sent;

      v_count := v_count + private.notify_users(v_event.estate_id, v_users, 'event',
        case when v_event.reminder_kind = 'event_hour' then 'Kegiatan klub ' || v_event.club_name || ' mulai 1 jam lagi'
             else 'Pengingat kegiatan klub besok' end,
        v_event.title || ' · ' || to_char(v_event.start_at at time zone v_event.timezone, 'DD/MM HH24:MI'),
        '/kegiatan/' || v_event.id, jsonb_build_object('event_id', v_event.id));
    exception when others then
      perform private.log_estate_job_failure('club_event_reminders', v_event.estate_id, sqlerrm);
    end;
  end loop;
  return v_count;
end;
$$;
revoke all on function private.club_event_reminders() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('club_event_reminders', '*/15 * * * *', 'select private.club_event_reminders()');
  end if;
end;
$$;
