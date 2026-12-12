create table public.visitor_watchlist (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text,
  vehicle_plate text,
  reason text not null,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (nullif(btrim(name), '') is not null or nullif(btrim(vehicle_plate), '') is not null)
);
create index visitor_watchlist_estate_idx on public.visitor_watchlist (estate_id) where is_active;
alter table public.visitor_watchlist enable row level security;
revoke all on public.visitor_watchlist from anon, authenticated;
grant select, insert, update on public.visitor_watchlist to authenticated;
create policy visitor_watchlist_read on public.visitor_watchlist for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    (select private.has_role_fresh('security')) or (select private.has_role_fresh('koordinator_security'))
    or (select private.has_role_fresh('super_admin'))
  ));
create policy visitor_watchlist_insert on public.visitor_watchlist for insert to authenticated
  with check (estate_id = (select private.estate_id()) and (select private.aal2()) and (
    (select private.has_role_fresh('koordinator_security')) or (select private.has_role_fresh('super_admin'))
  ));
create policy visitor_watchlist_update on public.visitor_watchlist for update to authenticated
  using (estate_id = (select private.estate_id()) and (select private.aal2()) and (
    (select private.has_role_fresh('koordinator_security')) or (select private.has_role_fresh('super_admin'))
  ))
  with check (estate_id = (select private.estate_id()) and (select private.aal2()) and (
    (select private.has_role_fresh('koordinator_security')) or (select private.has_role_fresh('super_admin'))
  ));

create table public.visitor_logs (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  pass_id uuid references public.visitor_passes(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  host_id uuid references auth.users(id),
  visitor_name text,
  visitor_phone text,
  vehicle_plate text,
  visitor_type public.visitor_type not null,
  purpose text,
  photo_path text,
  status public.visitor_log_status not null,
  host_decision public.host_decision,
  host_decided_at timestamptz,
  host_decided_by uuid references auth.users(id),
  decision_deadline_at timestamptz,
  check_in_at timestamptz,
  check_in_by uuid references auth.users(id),
  check_out_at timestamptz,
  check_out_by uuid references auth.users(id),
  watchlist_id uuid references public.visitor_watchlist(id),
  notes text,
  anonymized_at timestamptz,
  created_at timestamptz not null default now()
);
create index visitor_logs_estate_time_idx on public.visitor_logs (estate_id, created_at desc, id);
create index visitor_logs_inside_idx on public.visitor_logs (estate_id, check_in_at) where status = 'checked_in';
create index visitor_logs_awaiting_idx on public.visitor_logs (estate_id, decision_deadline_at) where status = 'awaiting_host';
create index visitor_logs_unit_time_idx on public.visitor_logs (unit_id, created_at desc);
create index visitor_logs_pass_idx on public.visitor_logs (pass_id) where pass_id is not null;
create index visitor_logs_rt_idx on public.visitor_logs (rt_id);
create index visitor_logs_host_idx on public.visitor_logs (host_id);
create index visitor_logs_watchlist_idx on public.visitor_logs (watchlist_id) where watchlist_id is not null;
create index visitor_logs_plate_trgm_idx on public.visitor_logs using gin (vehicle_plate extensions.gin_trgm_ops);
create unique index visitor_logs_open_pass_idx on public.visitor_logs (pass_id)
  where pass_id is not null and status = 'checked_in';
alter table public.visitor_logs enable row level security;
revoke all on public.visitor_logs from anon, authenticated;
grant select on public.visitor_logs to authenticated;
create policy visitor_logs_read on public.visitor_logs for select to authenticated
  using (estate_id = (select private.estate_id()) and (
    unit_id = any((select private.my_occupied_unit_ids())::uuid[])
    or (select private.has_role_fresh('security'))
    or (select private.has_role_fresh('koordinator_security'))
    or (select private.has_role_fresh('super_admin'))
    or (select private.has_role_fresh('ketua_rw'))
    or private.is_rt_head_of_fresh(rt_id)
  ));

create function private.visitor_gate_pass(p_token text, p_lock boolean)
returns public.visitor_passes
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_pass public.visitor_passes;
begin
  if v_estate is null or not private.has_role_fresh('security') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'visitor_gate.invalid_code';
  end if;
  if p_lock then
    select * into v_pass from public.visitor_passes
    where estate_id = v_estate and token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    for update;
  else
    select * into v_pass from public.visitor_passes
    where estate_id = v_estate and token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  end if;
  if not found then raise exception 'visitor_gate.invalid_code'; end if;
  return v_pass;
end;
$$;

create function private.visitor_gate_watchlist(p_pass public.visitor_passes)
returns public.visitor_watchlist
language sql stable security definer set search_path = ''
as $$
  select w.* from public.visitor_watchlist w
  where w.estate_id = p_pass.estate_id and w.is_active and (
    lower(btrim(w.name)) = lower(btrim(p_pass.visitor_name))
    or (nullif(regexp_replace(upper(w.vehicle_plate), '[^A-Z0-9]', '', 'g'), '')
      = nullif(regexp_replace(upper(p_pass.vehicle_plate), '[^A-Z0-9]', '', 'g'), ''))
  )
  order by w.created_at, w.id limit 1
$$;

create function private.describe_visitor_entry(
  p_pass public.visitor_passes, p_log uuid, p_watchlist public.visitor_watchlist
) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'action', case when p_log is null then 'check_in' else 'check_out' end,
    'log_id', p_log,
    'visitor_name', p_pass.visitor_name,
    'unit_label', u.label,
    'host_name', p.full_name,
    'purpose', p_pass.purpose,
    'watchlist_warning', p_watchlist.reason
  )
  from public.units u
  left join public.profiles p on p.id = p_pass.host_id and p.estate_id = u.estate_id
  where u.id = p_pass.unit_id and u.estate_id = p_pass.estate_id
$$;

create function private.visitor_gate_open_log(p_pass public.visitor_passes)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_log uuid;
begin
  select id into v_log from public.visitor_logs
  where estate_id = p_pass.estate_id and pass_id = p_pass.id and status = 'checked_in';
  if v_log is not null then return v_log; end if;
  if p_pass.status <> 'active' or now() < p_pass.valid_from or now() >= p_pass.valid_until then
    raise exception 'visitor_gate.pass_unavailable';
  end if;
  return null;
end;
$$;
revoke all on function private.visitor_gate_pass(text, boolean),
  private.visitor_gate_watchlist(public.visitor_passes),
  private.describe_visitor_entry(public.visitor_passes, uuid, public.visitor_watchlist),
  private.visitor_gate_open_log(public.visitor_passes) from public, anon, authenticated;

create function public.preview_visitor_entry(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_pass public.visitor_passes := private.visitor_gate_pass(p_token, false);
begin
  return private.describe_visitor_entry(v_pass, private.visitor_gate_open_log(v_pass),
    private.visitor_gate_watchlist(v_pass));
end;
$$;

create function public.visitor_check_in(p_token text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_pass public.visitor_passes := private.visitor_gate_pass(p_token, true);
  v_log uuid := private.visitor_gate_open_log(v_pass);
  v_watchlist public.visitor_watchlist := private.visitor_gate_watchlist(v_pass);
begin
  if v_log is null then
    insert into public.visitor_logs (
      estate_id, pass_id, unit_id, rt_id, host_id, visitor_name, visitor_phone, vehicle_plate,
      visitor_type, purpose, status, check_in_at, check_in_by, watchlist_id
    )
    select v_pass.estate_id, v_pass.id, u.id, u.rt_id, v_pass.host_id, v_pass.visitor_name,
      v_pass.visitor_phone, v_pass.vehicle_plate, v_pass.visitor_type, v_pass.purpose,
      'checked_in', now(), auth.uid(), v_watchlist.id
    from public.units u where u.id = v_pass.unit_id and u.estate_id = v_pass.estate_id
    returning id into v_log;
    update public.visitor_passes set used_count = used_count + 1,
      status = case when is_multi_entry then status else 'used'::public.visitor_pass_status end
    where id = v_pass.id and estate_id = v_pass.estate_id;
    perform private.notify_users(v_pass.estate_id, array[v_pass.host_id], 'visitor',
      'Tamu sudah masuk', format('Tamu Anda, %s, sudah masuk.', v_pass.visitor_name),
      '/tamu', jsonb_build_object('visitor_log_id', v_log), 'high');
  end if;
  return private.describe_visitor_entry(v_pass, v_log, v_watchlist);
end;
$$;

create function public.visitor_check_out(p_log_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
begin
  if v_estate is null or not private.has_role_fresh('security') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  update public.visitor_logs set status = 'checked_out', check_out_at = now(), check_out_by = auth.uid()
  where id = p_log_id and estate_id = v_estate and status = 'checked_in';
  if not found and not exists (
    select 1 from public.visitor_logs where id = p_log_id and estate_id = v_estate and status = 'checked_out'
  ) then
    raise exception 'visitor_gate.pass_unavailable';
  end if;
end;
$$;

create function public.list_inside_visitors()
returns table (id uuid, visitor_name text, unit_label text, check_in_at timestamptz, overdue boolean)
language sql stable security definer set search_path = ''
as $$
  select l.id, l.visitor_name, u.label, l.check_in_at, l.check_in_at <= now() - interval '24 hours'
  from public.visitor_logs l
  join public.units u on u.estate_id = l.estate_id and u.id = l.unit_id
  where l.estate_id = (select private.estate_id()) and l.status = 'checked_in'
    and ((select private.has_role_fresh('security')) or (select private.has_role_fresh('koordinator_security')))
  order by l.check_in_at, l.id
$$;

revoke all on function public.preview_visitor_entry(text), public.visitor_check_in(text),
  public.visitor_check_out(uuid), public.list_inside_visitors() from public, anon, authenticated;
grant execute on function public.preview_visitor_entry(text), public.visitor_check_in(text),
  public.visitor_check_out(uuid), public.list_inside_visitors() to authenticated;
