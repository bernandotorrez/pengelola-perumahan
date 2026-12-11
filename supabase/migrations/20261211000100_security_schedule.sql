create table public.security_posts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (btrim(name) <> ''),
  phone text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  is_active boolean not null default true,
  unique (estate_id, name),
  unique (estate_id, id)
);

create table public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (btrim(name) <> ''),
  start_time time not null,
  end_time time not null,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  check (start_time <> end_time and start_time < time '24:00' and end_time < time '24:00'),
  unique (estate_id, name),
  unique (estate_id, id)
);

create table public.security_shifts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id),
  post_id uuid,
  template_id uuid,
  shift_date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status public.shift_status not null default 'scheduled',
  check_in_at timestamptz,
  check_in_photo_path text,
  check_in_lat double precision,
  check_in_lng double precision,
  is_late boolean not null default false,
  check_out_at timestamptz,
  check_out_photo_path text,
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (estate_id, post_id) references public.security_posts(estate_id, id),
  foreign key (estate_id, template_id) references public.shift_templates(estate_id, id),
  check (end_at > start_at),
  constraint security_shifts_no_overlap exclude using gist (
    user_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status <> 'cancelled') deferrable initially immediate
);

create index security_shifts_active_gist on public.security_shifts
  using gist (estate_id, tstzrange(start_at, end_at, '[)')) where status in ('scheduled', 'on_duty');
create index security_shifts_user_date_idx on public.security_shifts (user_id, shift_date);
create index security_shifts_estate_date_idx on public.security_shifts (estate_id, shift_date);
create index security_shifts_post_idx on public.security_shifts (estate_id, post_id);
create index security_shifts_template_idx on public.security_shifts (estate_id, template_id);

create trigger set_updated_at before update on public.security_shifts
for each row execute function private.set_updated_at();

create function private.can_configure_security_schedule()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2()
    and (private.has_role_fresh('koordinator_security') or private.has_role_fresh('super_admin'))
$$;

create function private.require_security_coordinator()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or not (private.aal2() and private.has_role_fresh('koordinator_security')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return v_estate_id;
end
$$;

alter table public.security_posts enable row level security;
alter table public.shift_templates enable row level security;
alter table public.security_shifts enable row level security;

revoke all on public.security_posts, public.shift_templates, public.security_shifts from public, anon, authenticated;
grant select on public.security_posts, public.shift_templates, public.security_shifts to authenticated;
grant insert (estate_id, name, phone, lat, lng, is_active),
  update (name, phone, lat, lng, is_active) on public.security_posts to authenticated;
grant insert (estate_id, name, start_time, end_time, sort_order, is_active),
  update (name, start_time, end_time, sort_order, is_active) on public.shift_templates to authenticated;

create policy security_posts_read on public.security_posts for select to authenticated
using (
  estate_id = (select private.estate_id())
  and ((select private.is_board()) or (select private.has_role('security')))
);
create policy security_posts_create on public.security_posts for insert to authenticated
with check (
  estate_id = (select private.estate_id()) and (select private.can_configure_security_schedule())
);
create policy security_posts_edit on public.security_posts for update to authenticated
using (estate_id = (select private.estate_id()) and (select private.can_configure_security_schedule()))
with check (estate_id = (select private.estate_id()) and (select private.can_configure_security_schedule()));

create policy shift_templates_read on public.shift_templates for select to authenticated
using (
  estate_id = (select private.estate_id())
  and ((select private.is_board()) or (select private.has_role('security')))
);
create policy shift_templates_create on public.shift_templates for insert to authenticated
with check (
  estate_id = (select private.estate_id()) and (select private.can_configure_security_schedule())
);
create policy shift_templates_edit on public.shift_templates for update to authenticated
using (estate_id = (select private.estate_id()) and (select private.can_configure_security_schedule()))
with check (estate_id = (select private.estate_id()) and (select private.can_configure_security_schedule()));

create policy security_shifts_read on public.security_shifts for select to authenticated
using (
  estate_id = (select private.estate_id())
  and (
    user_id = (select auth.uid())
    or (select private.has_any_role(array['koordinator_security', 'super_admin', 'ketua_rw']))
  )
);

create function private.seed_security_schedule(p_estate_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.security_posts (estate_id, name)
  values (p_estate_id, 'Pos Utama')
  on conflict (estate_id, name) do nothing;

  insert into public.shift_templates (estate_id, name, start_time, end_time, sort_order)
  values
    (p_estate_id, 'Pagi', '06:00', '14:00', 1),
    (p_estate_id, 'Siang', '14:00', '22:00', 2),
    (p_estate_id, 'Malam', '22:00', '06:00', 3)
  on conflict (estate_id, name) do nothing
$$;

create function private.seed_new_estate_security_schedule()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.seed_security_schedule(new.id);
  return new;
end
$$;

create trigger seed_estate_security_schedule after insert on public.estates
for each row execute function private.seed_new_estate_security_schedule();

do $$
begin
  perform private.seed_security_schedule(e.id) from public.estates e;
end
$$;

create view public.v_security_on_duty with (security_invoker = true) as
select s.estate_id, s.id as shift_id, s.user_id, p.full_name, s.post_id,
  sp.name as post_name, s.start_at, s.end_at, s.status
from public.security_shifts s
join public.profiles p on p.id = s.user_id and p.estate_id = s.estate_id
left join public.security_posts sp on sp.id = s.post_id and sp.estate_id = s.estate_id
where s.status in ('scheduled', 'on_duty') and now() <@ tstzrange(s.start_at, s.end_at, '[)');

revoke all on public.v_security_on_duty from public, anon, authenticated;
grant select on public.v_security_on_duty to authenticated;

create function public.get_on_duty_security()
returns table (full_name text, post_name text, start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select v.full_name, v.post_name, v.start_at, v.end_at
  from public.v_security_on_duty v
  where v.estate_id = private.estate_id()
  order by v.post_name, v.full_name, v.shift_id
$$;

create function public.get_security_roster(p_from date, p_to date)
returns table (
  shift_id uuid, user_id uuid, full_name text, post_id uuid, post_name text,
  template_id uuid, template_name text, shift_date date, start_at timestamptz,
  end_at timestamptz, status public.shift_status
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
begin
  if v_estate_id is null or not (private.is_board() or private.has_role('security')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from > p_to then
    raise exception 'common.invalid_input' using errcode = '22023';
  end if;

  return query
  select s.id, s.user_id, p.full_name, s.post_id, post.name, s.template_id, t.name,
    s.shift_date, s.start_at, s.end_at, s.status
  from public.security_shifts s
  join public.profiles p on p.id = s.user_id and p.estate_id = s.estate_id
  left join public.security_posts post on post.id = s.post_id and post.estate_id = s.estate_id
  left join public.shift_templates t on t.id = s.template_id and t.estate_id = s.estate_id
  where s.estate_id = v_estate_id and s.shift_date between p_from and p_to and s.status <> 'cancelled'
  order by s.start_at, p.full_name, s.id;
end
$$;

create function public.get_security_staff()
returns table (user_id uuid, full_name text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_security_coordinator();
begin
  return query
  select p.id, p.full_name
  from public.profiles p
  join public.user_roles r on r.user_id = p.id and r.estate_id = p.estate_id
  where p.estate_id = v_estate_id and p.anonymized_at is null and r.role = 'security' and r.revoked_at is null
  order by p.full_name, p.id;
end
$$;

create function public.save_security_shift(
  p_user_id uuid, p_post_id uuid, p_template_id uuid, p_shift_date date, p_shift_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_security_coordinator();
  v_template public.shift_templates%rowtype;
  v_timezone text;
  v_start timestamptz;
  v_end timestamptz;
  v_shift_id uuid;
begin
  select t.* into v_template from public.shift_templates t
  where t.id = p_template_id and t.estate_id = v_estate_id and t.is_active;

  if not found or p_shift_date is null or not isfinite(p_shift_date) or not exists (
    select from public.security_posts where id = p_post_id and estate_id = v_estate_id and is_active
  ) or not exists (
    select from public.user_roles r join public.profiles p on p.id = r.user_id and p.estate_id = r.estate_id
    where r.user_id = p_user_id and r.estate_id = v_estate_id and r.role = 'security'
      and r.revoked_at is null and p.anonymized_at is null
  ) then
    raise exception 'common.invalid_input' using errcode = '22023';
  end if;

  select timezone into v_timezone from public.estates where id = v_estate_id;
  v_start := (p_shift_date + v_template.start_time) at time zone v_timezone;
  v_end := (p_shift_date + (v_template.end_time < v_template.start_time)::integer + v_template.end_time)
    at time zone v_timezone;

  if p_shift_id is null then
    insert into public.security_shifts (estate_id, user_id, post_id, template_id, shift_date, start_at, end_at)
    values (v_estate_id, p_user_id, p_post_id, p_template_id, p_shift_date, v_start, v_end)
    returning id into v_shift_id;
  else
    update public.security_shifts
    set user_id = p_user_id, post_id = p_post_id, template_id = p_template_id, shift_date = p_shift_date,
        start_at = v_start, end_at = v_end
    where id = p_shift_id and estate_id = v_estate_id and status = 'scheduled'
    returning id into v_shift_id;
    if not found then
      raise exception 'common.not_found' using errcode = 'P0002';
    end if;
  end if;

  return v_shift_id;
exception when exclusion_violation then
  raise exception 'shift.overlap' using errcode = '23P01';
end
$$;

create function public.cancel_security_shift(p_shift_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_security_coordinator();
begin
  update public.security_shifts set status = 'cancelled'
  where id = p_shift_id and estate_id = v_estate_id and status = 'scheduled';
  if not found then
    raise exception 'common.not_found' using errcode = 'P0002';
  end if;
end
$$;

create function public.copy_security_schedule(p_from_start date, p_from_end date, p_to_start date)
returns table (copied_count integer, conflict_count integer, skipped_count integer)
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate_id uuid := private.require_security_coordinator();
  v_timezone text;
  v_offset integer;
  v_source record;
begin
  if p_from_start is null or p_from_end is null or p_to_start is null or not isfinite(p_from_start)
    or not isfinite(p_from_end) or not isfinite(p_to_start) or p_from_end < p_from_start then
    raise exception 'common.invalid_input' using errcode = '22023';
  end if;

  select timezone into v_timezone from public.estates where id = v_estate_id;
  v_offset := p_to_start - p_from_start;
  copied_count := 0;
  conflict_count := 0;
  skipped_count := 0;

  for v_source in
    select s.*, (
      post.is_active and t.is_active and p.anonymized_at is null and r.user_id is not null
    ) is_assignable
    from public.security_shifts s
    left join public.security_posts post on post.id = s.post_id and post.estate_id = s.estate_id
    left join public.shift_templates t on t.id = s.template_id and t.estate_id = s.estate_id
    join public.profiles p on p.id = s.user_id and p.estate_id = s.estate_id
    left join public.user_roles r on r.user_id = s.user_id and r.estate_id = s.estate_id
      and r.role = 'security' and r.revoked_at is null
    where s.estate_id = v_estate_id and s.shift_date between p_from_start and p_from_end
      and s.status <> 'cancelled'
    order by s.start_at, s.user_id, s.id
  loop
    if v_source.is_assignable is not true then
      skipped_count := skipped_count + 1;
      continue;
    end if;

    -- Shift local dates before converting back to timestamptz so the posted hours are preserved.
    begin
      insert into public.security_shifts (estate_id, user_id, post_id, template_id, shift_date, start_at, end_at)
      values (v_estate_id, v_source.user_id, v_source.post_id, v_source.template_id, v_source.shift_date + v_offset,
        ((v_source.start_at at time zone v_timezone) + make_interval(days => v_offset)) at time zone v_timezone,
        ((v_source.end_at at time zone v_timezone) + make_interval(days => v_offset)) at time zone v_timezone
      );
      copied_count := copied_count + 1;
    exception when exclusion_violation then
      conflict_count := conflict_count + 1;
    end;
  end loop;

  return next;
end
$$;

revoke execute on function private.can_configure_security_schedule() from public, anon;
grant execute on function private.can_configure_security_schedule() to authenticated;
revoke execute on function private.require_security_coordinator(),
  private.seed_security_schedule(uuid), private.seed_new_estate_security_schedule() from public, anon, authenticated;

revoke execute on function public.get_on_duty_security(), public.get_security_roster(date, date),
  public.get_security_staff(), public.save_security_shift(uuid, uuid, uuid, date, uuid),
  public.cancel_security_shift(uuid), public.copy_security_schedule(date, date, date) from public, anon;
grant execute on function public.get_on_duty_security(), public.get_security_roster(date, date),
  public.get_security_staff(), public.save_security_shift(uuid, uuid, uuid, date, uuid),
  public.cancel_security_shift(uuid), public.copy_security_schedule(date, date, date) to authenticated;
