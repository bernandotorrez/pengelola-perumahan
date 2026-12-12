alter publication supabase_realtime add table public.visitor_logs;

create function private.is_visitor_photo(p_path text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_path ~ '^[0-9a-f-]{36}/[0-9]{4}-(0[1-9]|1[0-2])/[0-9a-f-]{36}[.](jpg|webp)$'
$$;
revoke all on function private.is_visitor_photo(text) from public, anon;
grant execute on function private.is_visitor_photo(text) to authenticated;

create policy visitor_photo_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'security-attendance'
    and split_part(name, '/', 1) = (select private.estate_id())::text
    and (select private.has_role_fresh('security'))
    and private.is_visitor_photo(name)
  );

create policy visitor_photo_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'security-attendance'
    and split_part(name, '/', 1) = (select private.estate_id())::text
    and private.is_visitor_photo(name)
    and (
      (owner_id = (select auth.uid())::text and (select private.has_role_fresh('security')))
      or (
        (select private.aal2())
        and ((select private.has_role_fresh('koordinator_security')) or (select private.has_role_fresh('super_admin')))
      )
    )
  );

create function private.visitor_unit_residents(p_estate uuid, p_unit uuid)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(distinct r.user_id), '{}'::uuid[])
  from public.residents r
  join public.households h on h.id = r.household_id and h.estate_id = r.estate_id and h.unit_id = r.unit_id
  join public.profiles p on p.id = r.user_id and p.estate_id = r.estate_id
  where r.estate_id = p_estate and r.unit_id = p_unit
    and r.is_active and h.status = 'verified'
$$;
revoke all on function private.visitor_unit_residents(uuid, uuid) from public, anon, authenticated;

create function private.visitor_gate_unit(p_unit_id uuid)
returns public.units
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_unit public.units;
begin
  if v_estate is null or not private.has_role_fresh('security') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  select * into v_unit from public.units where id = p_unit_id and estate_id = v_estate;
  if not found then raise exception 'common.forbidden' using errcode = '42501'; end if;
  return v_unit;
end;
$$;
revoke all on function private.visitor_gate_unit(uuid) from public, anon, authenticated;

create function public.visitor_walk_in(
  p_unit_id uuid,
  p_name text,
  p_type public.visitor_type,
  p_purpose text,
  p_plate text default null,
  p_photo_path text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_unit public.units := private.visitor_gate_unit(p_unit_id);
  v_name text := nullif(btrim(p_name), '');
  v_purpose text := nullif(btrim(p_purpose), '');
  v_plate text := nullif(btrim(p_plate), '');
  v_timeout integer;
  v_log uuid;
  v_candidate public.visitor_passes;
  v_watchlist public.visitor_watchlist;
begin
  if v_name is null or char_length(v_name) not between 2 and 80 or p_type is null
    or v_purpose is null or char_length(v_purpose) > 200 or char_length(v_plate) > 20 then
    raise exception 'visitor_walk_in.invalid_details';
  end if;
  if p_photo_path is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'security-attendance'
      and name = p_photo_path
      and split_part(name, '/', 1) = v_unit.estate_id::text
      and private.is_visitor_photo(name)
      and owner_id = auth.uid()::text
  ) then
    raise exception 'visitor_walk_in.invalid_photo';
  end if;

  select visitor_host_timeout_seconds into v_timeout
  from public.estate_settings where estate_id = v_unit.estate_id;
  v_candidate.estate_id := v_unit.estate_id;
  v_candidate.visitor_name := v_name;
  v_candidate.vehicle_plate := v_plate;
  v_watchlist := private.visitor_gate_watchlist(v_candidate);

  insert into public.visitor_logs(
    estate_id, unit_id, rt_id, visitor_name, visitor_type, purpose, vehicle_plate, photo_path,
    status, decision_deadline_at, watchlist_id
  )
  values (
    v_unit.estate_id, v_unit.id, v_unit.rt_id, v_name, p_type, v_purpose, v_plate, p_photo_path,
    'awaiting_host', now() + make_interval(secs => case when v_timeout > 0 then v_timeout else 180 end),
    v_watchlist.id
  )
  returning id into v_log;

  perform private.notify_users(
    v_unit.estate_id, private.visitor_unit_residents(v_unit.estate_id, v_unit.id), 'visitor',
    'Tamu menunggu izin masuk', format('%s menunggu di pos security.', v_name),
    '/tamu?permintaan=' || v_log, jsonb_build_object('visitor_log_id', v_log), 'high', false
  );
  return v_log;
end;
$$;

create function public.visitor_courier(
  p_unit_id uuid,
  p_type public.visitor_type,
  p_note text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_unit public.units := private.visitor_gate_unit(p_unit_id);
  v_note text := nullif(btrim(p_note), '');
  v_log uuid;
begin
  if p_type is null or p_type not in ('courier', 'ride_hailing') or char_length(v_note) > 500 then
    raise exception 'visitor_walk_in.invalid_details';
  end if;
  insert into public.visitor_logs(
    estate_id, unit_id, rt_id, visitor_type, status, check_in_at, check_in_by, notes
  )
  values (v_unit.estate_id, v_unit.id, v_unit.rt_id, p_type, 'checked_in', now(), auth.uid(), v_note)
  returning id into v_log;
  perform private.notify_users(
    v_unit.estate_id, private.visitor_unit_residents(v_unit.estate_id, v_unit.id), 'visitor',
    case when p_type = 'courier' then 'Kurir sudah masuk' else 'Ojek online sudah masuk' end,
    'Petugas security sudah mencatat kedatangan untuk rumah Anda.',
    '/tamu', jsonb_build_object('visitor_log_id', v_log), 'normal', false
  );
  return v_log;
end;
$$;

create function public.visitor_host_decide(p_log_id uuid, p_decision public.host_decision)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_log public.visitor_logs;
  v_time timestamptz;
begin
  select * into v_log from public.visitor_logs where id = p_log_id and estate_id = v_estate for update;
  if not found or auth.uid() is null
    or not auth.uid() = any(private.visitor_unit_residents(v_estate, v_log.unit_id)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise exception 'visitor_walk_in.invalid_details';
  end if;
  if v_log.status <> 'awaiting_host' then raise exception 'visitor_walk_in.unavailable'; end if;
  v_time := clock_timestamp();
  if v_log.decision_deadline_at is null or v_log.decision_deadline_at <= v_time then
    raise exception 'visitor_walk_in.expired';
  end if;

  update public.visitor_logs
  set status = case when p_decision = 'approved' then 'checked_in' else 'denied' end::public.visitor_log_status,
    host_id = auth.uid(), host_decision = p_decision, host_decided_at = v_time, host_decided_by = auth.uid(),
    check_in_at = case when p_decision = 'approved' then v_time end,
    check_in_by = case when p_decision = 'approved' then auth.uid() end
  where id = v_log.id and estate_id = v_estate;
end;
$$;

create function public.visitor_security_decide(p_log_id uuid, p_allow boolean, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_note text := nullif(btrim(p_note), '');
  v_log public.visitor_logs;
  v_time timestamptz;
begin
  if v_estate is null or not private.has_role_fresh('security') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_allow is null or v_note is null or char_length(v_note) > 500 then
    raise exception 'visitor_walk_in.note_required';
  end if;
  select * into v_log from public.visitor_logs where id = p_log_id and estate_id = v_estate for update;
  if not found then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_log.status <> 'awaiting_host' then raise exception 'visitor_walk_in.unavailable'; end if;
  v_time := clock_timestamp();
  if v_log.decision_deadline_at is null or v_log.decision_deadline_at > v_time then
    raise exception 'visitor_walk_in.too_early';
  end if;

  update public.visitor_logs
  set status = case when p_allow then 'checked_in' else 'denied' end::public.visitor_log_status,
    host_decision = 'security_decided', host_decided_at = v_time, host_decided_by = auth.uid(),
    check_in_at = case when p_allow then v_time end,
    check_in_by = case when p_allow then auth.uid() end,
    notes = v_note
  where id = v_log.id and estate_id = v_estate;
  perform private.notify_users(
    v_estate, private.visitor_unit_residents(v_estate, v_log.unit_id), 'visitor',
    case when p_allow then 'Tamu diizinkan masuk' else 'Tamu ditolak petugas' end,
    'Petugas security memutuskan setelah batas waktu konfirmasi berakhir.',
    '/tamu?permintaan=' || v_log.id, jsonb_build_object('visitor_log_id', v_log.id), 'normal', false
  );
end;
$$;

revoke all on function public.visitor_walk_in(uuid, text, public.visitor_type, text, text, text),
  public.visitor_courier(uuid, public.visitor_type, text), public.visitor_host_decide(uuid, public.host_decision),
  public.visitor_security_decide(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.visitor_walk_in(uuid, text, public.visitor_type, text, text, text),
  public.visitor_courier(uuid, public.visitor_type, text), public.visitor_host_decide(uuid, public.host_decision),
  public.visitor_security_decide(uuid, boolean, text) to authenticated;

create function private.visitor_housekeeping()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid;
  v_log uuid;
  v_users uuid[];
begin
  for v_estate in select id from public.estates loop
    update public.visitor_passes set status = 'expired'
    where estate_id = v_estate and status = 'active' and valid_until <= now();

    for v_log in
      select id from public.visitor_logs
      where estate_id = v_estate and status = 'awaiting_host' and decision_deadline_at <= now()
      for update skip locked
    loop
      with new_recipients as (
        insert into private.sent_reminders (entity_id, user_id, kind)
        select v_log, ur.user_id, 'visitor_host_timeout'
        from public.user_roles ur
        join public.profiles p on p.id = ur.user_id and p.estate_id = ur.estate_id
        where ur.estate_id = v_estate and ur.role = 'security' and ur.revoked_at is null
        on conflict do nothing
        returning user_id
      )
      select array_agg(user_id) into v_users from new_recipients;

      perform private.notify_users(
        v_estate, v_users, 'visitor', 'Tuan rumah belum menjawab',
        'Batas waktu konfirmasi tamu berakhir. Petugas dapat mengambil keputusan.',
        '/security/tamu', jsonb_build_object('visitor_log_id', v_log), 'high', false
      );
    end loop;
  end loop;
end;
$$;
revoke all on function private.visitor_housekeeping() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('visitor_housekeeping', '*/5 * * * *', 'select private.visitor_housekeeping()');
  end if;
end
$$;
