insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('security-attendance', 'security-attendance', false, 1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create function private.security_attendance_photo_allowed(p_path text, p_upload boolean)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.security_shifts s
    where s.estate_id = (select private.estate_id())
      and split_part(p_path, '/', 1) = s.estate_id::text
      and split_part(p_path, '/', 2) = s.id::text
      and split_part(p_path, '/', 3) ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'
      and array_length(string_to_array(p_path, '/'), 1) = 3
      and (
        (s.user_id = auth.uid() and (select private.has_role_fresh('security'))
          and (not p_upload or s.status in ('scheduled', 'on_duty')))
        or (not p_upload and (select private.aal2())
          and ((select private.has_role_fresh('koordinator_security'))
            or (select private.has_role_fresh('super_admin'))))
      )
  )
$$;
revoke all on function private.security_attendance_photo_allowed(text, boolean) from public;
grant execute on function private.security_attendance_photo_allowed(text, boolean) to authenticated;

create policy security_attendance_select on storage.objects
  for select to authenticated
  using (bucket_id = 'security-attendance' and private.security_attendance_photo_allowed(name, false));
create policy security_attendance_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'security-attendance' and private.security_attendance_photo_allowed(name, true));

create function private.record_security_attendance(
  p_shift_id uuid, p_photo_path text, p_lat double precision, p_lng double precision, p_checkout boolean
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_shift public.security_shifts;
  v_now timestamptz := now();
begin
  if not private.has_role_fresh('security') or private.estate_id() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_shift from public.security_shifts
  where id = p_shift_id and estate_id = private.estate_id() and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_photo_path is not null and p_photo_path = (case
    when p_checkout then v_shift.check_out_photo_path else v_shift.check_in_photo_path end) then
    return;
  end if;
  if (p_checkout and v_shift.status <> 'on_duty') or (not p_checkout and v_shift.status <> 'scheduled') then
    raise exception 'security_attendance.invalid_status';
  end if;
  if not p_checkout and v_now not between v_shift.start_at - interval '15 minutes'
      and v_shift.start_at + interval '30 minutes' then
    raise exception 'security_attendance.window_closed';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'security_attendance.location_required';
  end if;
  if p_photo_path is null
    or (p_checkout and p_photo_path = v_shift.check_in_photo_path)
    or split_part(p_photo_path, '/', 2) <> v_shift.id::text
    or not private.security_attendance_photo_allowed(p_photo_path, true)
    or not exists (
      select 1 from storage.objects
      where bucket_id = 'security-attendance' and name = p_photo_path and owner_id = auth.uid()::text
    ) then
    raise exception 'security_attendance.invalid_photo';
  end if;
  if p_checkout then
    update public.security_shifts
    set status = 'completed', check_out_at = v_now, check_out_photo_path = p_photo_path
    where id = v_shift.id and estate_id = v_shift.estate_id;
  else
    update public.security_shifts
    set status = 'on_duty', check_in_at = v_now, check_in_photo_path = p_photo_path,
      check_in_lat = p_lat, check_in_lng = p_lng, is_late = v_now > v_shift.start_at + interval '15 minutes'
    where id = v_shift.id and estate_id = v_shift.estate_id;
  end if;
end;
$$;
revoke all on function private.record_security_attendance(uuid, text, double precision, double precision, boolean)
  from public, anon, authenticated;

create function public.security_check_in(
  p_shift_id uuid, p_photo_path text, p_lat double precision, p_lng double precision
) returns void
language sql security definer set search_path = ''
as $$ select private.record_security_attendance(p_shift_id, p_photo_path, p_lat, p_lng, false) $$;

create function public.security_check_out(
  p_shift_id uuid, p_photo_path text, p_lat double precision, p_lng double precision
) returns void
language sql security definer set search_path = ''
as $$ select private.record_security_attendance(p_shift_id, p_photo_path, p_lat, p_lng, true) $$;

create table public.shift_swap_requests (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  shift_id uuid not null references public.security_shifts(id),
  requester_id uuid not null references auth.users(id),
  target_user_id uuid not null references auth.users(id),
  target_shift_id uuid references public.security_shifts(id),
  reason text check (char_length(reason) <= 500),
  status public.swap_status not null default 'pending_peer',
  peer_decided_at timestamptz,
  coordinator_id uuid references auth.users(id),
  coordinator_decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index shift_swaps_shift_idx on public.shift_swap_requests (shift_id);
create index shift_swaps_target_shift_idx on public.shift_swap_requests (target_shift_id);
create index shift_swaps_requester_idx on public.shift_swap_requests (requester_id);
create index shift_swaps_target_user_idx on public.shift_swap_requests (target_user_id, status);
create index shift_swaps_coordinator_idx on public.shift_swap_requests (coordinator_id);
create unique index shift_swaps_one_open_request on public.shift_swap_requests (shift_id)
  where status in ('pending_peer', 'pending_coordinator');
alter table public.shift_swap_requests enable row level security;
revoke all on public.shift_swap_requests from anon, authenticated;
grant select on public.shift_swap_requests to authenticated;
create policy shift_swaps_read_eligible on public.shift_swap_requests for select to authenticated
  using (
    estate_id = (select private.estate_id()) and (
      auth.uid() in (requester_id, target_user_id)
      or ((select private.aal2()) and (select private.has_role_fresh('koordinator_security')))
    )
  );

create function private.is_security_officer(p_estate uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles where estate_id = p_estate and user_id = p_user
      and role = 'security' and revoked_at is null
  )
$$;
revoke all on function private.is_security_officer(uuid, uuid) from public, anon, authenticated;

create function public.request_shift_swap(
  p_shift_id uuid, p_target_user_id uuid, p_target_shift_id uuid default null, p_reason text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_request uuid;
begin
  if v_estate is null or not private.has_role_fresh('security') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_target_user_id = auth.uid() or not private.is_security_officer(v_estate, p_target_user_id)
    or not exists (
      select 1 from public.security_shifts where estate_id = v_estate and id = p_shift_id
        and user_id = auth.uid() and status = 'scheduled' and start_at > now()
    ) or (p_target_shift_id is not null and not exists (
      select 1 from public.security_shifts where estate_id = v_estate and id = p_target_shift_id
        and user_id = p_target_user_id and status = 'scheduled' and start_at > now()
    )) then
    raise exception 'security_attendance.invalid_swap';
  end if;
  insert into public.shift_swap_requests (estate_id, shift_id, requester_id, target_user_id, target_shift_id, reason)
  values (v_estate, p_shift_id, auth.uid(), p_target_user_id, p_target_shift_id, nullif(trim(p_reason), ''))
  returning id into v_request;
  perform private.notify_users(v_estate, array[p_target_user_id], 'security',
    'Permintaan tukar shift', 'Periksa permintaan tukar shift di jadwal jaga.', '/security/jadwal');
  return v_request;
end;
$$;

create function public.respond_shift_swap(p_request_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.shift_swap_requests;
  v_coordinators uuid[];
begin
  if not private.has_role_fresh('security') or p_approve is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  update public.shift_swap_requests
  set status = case when p_approve then 'pending_coordinator' else 'rejected' end::public.swap_status,
    peer_decided_at = now()
  where id = p_request_id and estate_id = private.estate_id()
    and target_user_id = auth.uid() and status = 'pending_peer'
  returning * into v_request;
  if not found then
    raise exception 'security_attendance.invalid_swap';
  end if;
  if p_approve then
    select array_agg(user_id) into v_coordinators from public.user_roles
    where estate_id = v_request.estate_id and role = 'koordinator_security' and revoked_at is null;
    perform private.notify_users(v_request.estate_id, v_coordinators, 'security',
      'Tukar shift menunggu persetujuan', 'Periksa permintaan di jadwal security.', '/admin/security/jadwal');
  else
    perform private.notify_users(v_request.estate_id, array[v_request.requester_id], 'security',
      'Tukar shift ditolak', 'Rekan jaga menolak permintaan tukar shift.', '/security/jadwal');
  end if;
end;
$$;

create function public.decide_shift_swap(p_request_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_request public.shift_swap_requests;
begin
  if not private.aal2() or not private.has_role_fresh('koordinator_security') or p_approve is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_request from public.shift_swap_requests
  where id = p_request_id and estate_id = private.estate_id() and status = 'pending_coordinator'
  for update;
  if not found then
    raise exception 'security_attendance.invalid_swap';
  end if;
  if p_approve then
    perform 1 from public.security_shifts where estate_id = v_request.estate_id
      and id in (v_request.shift_id, v_request.target_shift_id) order by id for update;
    if not private.is_security_officer(v_request.estate_id, v_request.requester_id)
      or not private.is_security_officer(v_request.estate_id, v_request.target_user_id)
      or not exists (
        select 1 from public.security_shifts where estate_id = v_request.estate_id and id = v_request.shift_id
          and user_id = v_request.requester_id and status = 'scheduled' and start_at > now()
      ) or (v_request.target_shift_id is not null and not exists (
        select 1 from public.security_shifts where estate_id = v_request.estate_id and id = v_request.target_shift_id
          and user_id = v_request.target_user_id and status = 'scheduled' and start_at > now()
      )) then
      raise exception 'security_attendance.invalid_swap';
    end if;
    set constraints public.security_shifts_no_overlap deferred;
    update public.security_shifts
    set user_id = case when id = v_request.shift_id then v_request.target_user_id else v_request.requester_id end
    where estate_id = v_request.estate_id and id in (v_request.shift_id, v_request.target_shift_id);
    set constraints public.security_shifts_no_overlap immediate;
  end if;
  update public.shift_swap_requests
  set status = case when p_approve then 'approved' else 'rejected' end::public.swap_status,
    coordinator_id = auth.uid(), coordinator_decided_at = now()
  where id = v_request.id and estate_id = v_request.estate_id;
  perform private.notify_users(v_request.estate_id, array[v_request.requester_id, v_request.target_user_id],
    'security', 'Keputusan tukar shift',
    case when p_approve then 'Tukar shift disetujui.' else 'Tukar shift ditolak.' end, '/security/jadwal');
exception when exclusion_violation then
  raise exception 'security_attendance.swap_overlap';
end;
$$;

create function public.list_shift_swap_requests()
returns table (
  id uuid, requester_id uuid, requester_name text, target_user_id uuid, target_name text,
  shift_start_at timestamptz, target_shift_start_at timestamptz, reason text, status public.swap_status
)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.requester_id, requester.full_name, r.target_user_id, target.full_name,
    s.start_at, target_shift.start_at, r.reason, r.status
  from public.shift_swap_requests r
  join public.profiles requester on requester.id = r.requester_id and requester.estate_id = r.estate_id
  join public.profiles target on target.id = r.target_user_id and target.estate_id = r.estate_id
  join public.security_shifts s on s.id = r.shift_id and s.estate_id = r.estate_id
  left join public.security_shifts target_shift on target_shift.id = r.target_shift_id and target_shift.estate_id = r.estate_id
  where r.estate_id = (select private.estate_id()) and (
    auth.uid() in (r.requester_id, r.target_user_id)
    or ((select private.aal2()) and (select private.has_role_fresh('koordinator_security')))
  )
  order by r.created_at desc
$$;

create function public.get_security_attendance_summary(p_month date)
returns table (user_id uuid, full_name text, shift_count integer, completed_count integer, absent_count integer, late_count integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month::timestamp)::date;
  v_estate uuid := private.estate_id();
  v_can_review boolean := private.aal2() and (
    private.has_role_fresh('koordinator_security') or private.has_role_fresh('super_admin') or private.has_role_fresh('ketua_rw')
  );
begin
  if v_estate is null or (not v_can_review and not private.has_role_fresh('security')) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  return query
    select s.user_id, p.full_name, count(*)::integer,
      count(*) filter (where s.status = 'completed')::integer,
      count(*) filter (where s.status = 'absent')::integer,
      count(*) filter (where s.is_late)::integer
    from public.security_shifts s
    join public.profiles p on p.id = s.user_id and p.estate_id = s.estate_id
    where s.estate_id = v_estate and s.shift_date >= v_month and s.shift_date < v_month + interval '1 month'
      and s.status <> 'cancelled' and (v_can_review or s.user_id = auth.uid())
    group by s.user_id, p.full_name order by p.full_name, s.user_id;
end;
$$;

create function private.mark_absent_security_shifts()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid;
  v_coordinators uuid[];
begin
  for v_estate in
    with missed as (
      update public.security_shifts set status = 'absent'
      where status = 'scheduled' and end_at <= now()
      returning estate_id
    )
    select distinct estate_id from missed
  loop
    select array_agg(user_id) into v_coordinators from public.user_roles
    where estate_id = v_estate and role = 'koordinator_security' and revoked_at is null;
    perform private.notify_users(v_estate, v_coordinators, 'security',
      'Shift tanpa absensi', 'Ada shift yang berakhir tanpa check-in.', '/admin/security/jadwal');
  end loop;
end;
$$;
revoke all on function private.mark_absent_security_shifts() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('security_absent_check', '*/15 * * * *', 'select private.mark_absent_security_shifts()');
  end if;
end;
$$;

revoke all on function public.security_check_in(uuid, text, double precision, double precision),
  public.security_check_out(uuid, text, double precision, double precision),
  public.request_shift_swap(uuid, uuid, uuid, text), public.respond_shift_swap(uuid, boolean),
  public.decide_shift_swap(uuid, boolean), public.list_shift_swap_requests(),
  public.get_security_attendance_summary(date)
  from public, anon, authenticated;
grant execute on function public.security_check_in(uuid, text, double precision, double precision),
  public.security_check_out(uuid, text, double precision, double precision),
  public.request_shift_swap(uuid, uuid, uuid, text), public.respond_shift_swap(uuid, boolean),
  public.decide_shift_swap(uuid, boolean), public.list_shift_swap_requests(),
  public.get_security_attendance_summary(date)
  to authenticated;
