-- Separate namespace for manual entry. Codes are never public URL credentials.
create table private.visitor_manual_codes (
  estate_id uuid not null references public.estates(id),
  pass_id uuid primary key references public.visitor_passes(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  unique (estate_id, code)
);
revoke all on private.visitor_manual_codes from public, anon, authenticated;

create function public.get_my_visitor_manual_code(p_pass_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_code text;
  v_bytes bytea;
begin
  perform 1 from public.visitor_passes p
  where p.estate_id = v_estate and p.id = p_pass_id and p.host_id = auth.uid()
    and p.status = 'active' and p.valid_until > now()
    and private.can_host_visitor_at(v_estate, p.unit_id)
  for update;
  if not found then raise exception 'common.forbidden' using errcode = '42501'; end if;

  select code into v_code from private.visitor_manual_codes
  where estate_id = v_estate and pass_id = p_pass_id;
  if found then return v_code; end if;

  -- Reclaim expired codes only after the visitor has left.
  delete from private.visitor_manual_codes c using public.visitor_passes p
  where c.estate_id = v_estate and p.estate_id = c.estate_id and p.id = c.pass_id
    and (p.valid_until <= now() or p.status <> 'active')
    and not exists (select 1 from public.visitor_logs l where l.estate_id = v_estate
      and l.pass_id = c.pass_id and l.status = 'checked_in');

  for attempt in 1..32 loop
    v_bytes := extensions.gen_random_bytes(3);
    v_code := lpad(((get_byte(v_bytes,0)*65536 + get_byte(v_bytes,1)*256 + get_byte(v_bytes,2)) % 1000000)::text, 6, '0');
    insert into private.visitor_manual_codes values (v_estate, p_pass_id, v_code)
    on conflict do nothing;
    if found then return v_code; end if;
  end loop;
  raise exception 'common.rate_limited';
end;
$$;
revoke all on function public.get_my_visitor_manual_code(uuid) from public, anon;
grant execute on function public.get_my_visitor_manual_code(uuid) to authenticated;

create function private.record_gate_entry(v_pass public.visitor_passes)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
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

revoke all on function private.record_gate_entry(public.visitor_passes) from public, anon, authenticated;

create or replace function public.visitor_check_in(p_token text)
returns jsonb language sql security definer set search_path = ''
as $$
  select private.record_gate_entry(private.visitor_gate_pass(p_token, true))
$$;

-- Bind confirmation to the exact pass previewed, even if the code is later recycled.
create function public.visitor_manual_entry(p_code text, p_confirm_pass_id uuid default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_pass public.visitor_passes;
  v_hits integer;
  v_log uuid;
begin
  if v_estate is null or not private.has_role_fresh('security') then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  insert into private.rate_limits (key, window_start, count)
  values (concat_ws(':','visitor_manual',v_estate,auth.uid()),date_trunc('minute',now()),1)
  on conflict (key, window_start) do update set count = private.rate_limits.count + 1
  returning count into v_hits;
  -- Returning errors keeps the attempt counter committed.
  if v_hits > 20 then return jsonb_build_object('error','rate_limited'); end if;

  select p.* into v_pass
  from private.visitor_manual_codes c
  join public.visitor_passes p on p.id = c.pass_id and p.estate_id = c.estate_id
  where c.estate_id = v_estate and c.code = p_code
    and (p_confirm_pass_id is null or p.id = p_confirm_pass_id)
  for update of p;
  if not found then return jsonb_build_object('error','invalid_code'); end if;

  begin
    v_log := private.visitor_gate_open_log(v_pass);
  exception when raise_exception then
    if sqlerrm <> 'visitor_gate.pass_unavailable' then raise; end if;
    return jsonb_build_object('error','pass_unavailable');
  end;
  if p_confirm_pass_id is not null then
    return private.record_gate_entry(v_pass);
  end if;
  return private.describe_visitor_entry(v_pass,v_log,private.visitor_gate_watchlist(v_pass))
    || jsonb_build_object('pass_id',v_pass.id);
end;
$$;
revoke all on function public.visitor_manual_entry(text,uuid) from public, anon;
grant execute on function public.visitor_manual_entry(text,uuid) to authenticated;
