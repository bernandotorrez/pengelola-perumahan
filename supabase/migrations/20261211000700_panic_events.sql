create table public.panic_events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  block_id uuid not null references public.blocks(id),
  rt_id uuid not null references public.rts(id),
  triggered_by uuid not null references auth.users(id),
  type public.panic_type not null default 'general',
  status public.panic_status not null default 'active',
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  accuracy_m real check (accuracy_m >= 0 and accuracy_m < 'Infinity'::real),
  triggered_at timestamptz not null default now(),
  cancel_window_ends_at timestamptz not null,
  neighbors_notified_at timestamptz,
  escalated_at timestamptz,
  acknowledged_by uuid references auth.users(id),
  acknowledged_at timestamptz,
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  resolution_note text,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  unique (estate_id, id),
  check ((lat is null) = (lng is null)),
  check (accuracy_m is null or lat is not null),
  check (status not in ('resolved','false_alarm') or nullif(btrim(resolution_note), '') is not null)
);
create index panic_events_open_idx on public.panic_events (estate_id, triggered_at) where status in ('active','acknowledged');
create index panic_events_estate_time_idx on public.panic_events (estate_id, triggered_at desc, id desc);
create index panic_events_trigger_user_idx on public.panic_events (triggered_by, triggered_at desc);
create index panic_events_unit_idx on public.panic_events (unit_id);
create index panic_events_block_idx on public.panic_events (block_id);
create index panic_events_rt_idx on public.panic_events (rt_id);
create index panic_events_ack_idx on public.panic_events (acknowledged_by) where acknowledged_by is not null;
create index panic_events_resolved_by_idx on public.panic_events (resolved_by) where resolved_by is not null;

create table public.panic_recipients (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  panic_event_id uuid not null,
  user_id uuid not null references auth.users(id),
  stage public.panic_stage not null,
  notified_at timestamptz not null default now(),
  push_sent_count smallint not null default 0,
  push_error text,
  seen_at timestamptz,
  unique (panic_event_id, user_id),
  foreign key (estate_id, panic_event_id) references public.panic_events(estate_id, id)
);
create index panic_recipients_user_idx on public.panic_recipients (user_id, notified_at desc);
create index panic_recipients_event_idx on public.panic_recipients (estate_id, panic_event_id);

create table public.panic_event_logs (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  panic_event_id uuid not null,
  actor_id uuid references auth.users(id),
  action text not null,
  note text,
  created_at timestamptz not null default now(),
  foreign key (estate_id, panic_event_id) references public.panic_events(estate_id, id)
);
create index panic_event_logs_event_idx on public.panic_event_logs (panic_event_id, created_at);
create index panic_event_logs_actor_idx on public.panic_event_logs (actor_id);
create unique index panic_event_logs_help_once on public.panic_event_logs (panic_event_id, actor_id) where action = 'helping';
create trigger prevent_delete before delete on public.panic_events
  for each row execute function private.prevent_delete();
create trigger prevent_delete before delete on public.panic_event_logs
  for each row execute function private.prevent_delete();

create function private.panic_board_access()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and exists (
    select 1 from public.user_roles
    where estate_id = private.estate_id() and user_id = auth.uid() and revoked_at is null
      and role in ('super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security')
  )
$$;

create function private.panic_response_role()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.has_role_fresh('security')
    or (private.aal2() and private.has_role_fresh('koordinator_security'))
$$;

create function private.panic_can_manage()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.aal2() and (
    private.has_role_fresh('koordinator_security') or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('super_admin')
  )
$$;

create function private.panic_is_recipient(p_estate uuid, p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.panic_recipients
    where estate_id = p_estate and panic_event_id = p_id and user_id = auth.uid()
  )
$$;

create function private.can_read_panic_event(p_estate uuid, p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_estate = private.estate_id() and exists (
    select 1 from public.panic_events e where e.estate_id = p_estate and e.id = p_id and (
      e.triggered_by = auth.uid() or private.panic_board_access()
      or private.panic_response_role() or private.panic_is_recipient(p_estate, p_id)
    )
  )
$$;
revoke all on function private.panic_board_access(), private.panic_response_role(),
  private.panic_can_manage(), private.panic_is_recipient(uuid, uuid), private.can_read_panic_event(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.panic_board_access(), private.panic_response_role(), private.can_read_panic_event(uuid, uuid)
  to authenticated;

alter table public.panic_events enable row level security;
alter table public.panic_recipients enable row level security;
alter table public.panic_event_logs enable row level security;
revoke all on public.panic_events, public.panic_recipients, public.panic_event_logs from public, anon, authenticated;
grant select on public.panic_events, public.panic_recipients, public.panic_event_logs to authenticated;
create policy panic_events_read on public.panic_events for select to authenticated
  using (private.can_read_panic_event(estate_id, id));
create policy panic_recipients_read on public.panic_recipients for select to authenticated
  using (
    estate_id = (select private.estate_id()) and (
      user_id = auth.uid() or (select private.panic_board_access()) or (select private.panic_response_role())
    )
  );
create policy panic_event_logs_read on public.panic_event_logs for select to authenticated
  using (private.can_read_panic_event(estate_id, panic_event_id));

alter publication supabase_realtime add table public.panic_events, public.panic_event_logs;

create function private.write_panic_event_log(p_event public.panic_events, p_action text, p_note text default null)
returns void
language sql security definer set search_path = ''
as $$
  insert into public.panic_event_logs (estate_id, panic_event_id, actor_id, action, note)
  values (p_event.estate_id, p_event.id, auth.uid(), p_action, p_note)
$$;
revoke all on function private.write_panic_event_log(public.panic_events, text, text)
  from public, anon, authenticated;

create function public.trigger_panic(
  p_unit_id uuid default null, p_lat double precision default null, p_lng double precision default null,
  p_accuracy real default null, p_client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
  v_user uuid := auth.uid();
  v_settings public.estate_settings;
  v_unit public.units;
  v_event public.panic_events;
  v_pending private.idempotency_keys;
  v_result jsonb;
begin
  if v_estate is null or v_user is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('panic:' || v_user::text, 0));
  if p_client_request_id is not null then
    select * into v_pending from private.idempotency_keys where key = p_client_request_id;
    if found then
      if v_pending.user_id <> v_user or v_pending.rpc <> 'trigger_panic' then
        raise exception 'common.forbidden' using errcode = '42501';
      end if;
      if v_pending.created_at > now() - interval '24 hours' then return v_pending.result; end if;
      delete from private.idempotency_keys where key = p_client_request_id and user_id = v_user;
    end if;
  end if;

  select u.* into v_unit from public.units u
  where u.estate_id = v_estate
    and u.id = coalesce(p_unit_id, (private.my_occupied_unit_ids())[1])
    and (
      u.id = any(private.my_occupied_unit_ids())
      or private.panic_board_access() or private.panic_response_role()
    );
  if not found then raise exception 'panicBackend.unit_required'; end if;
  if (p_lat is null) <> (p_lng is null) or p_lat not between -90 and 90 or p_lng not between -180 and 180
    or (p_accuracy is not null and (p_lat is null or p_accuracy < 0 or p_accuracy >= 'Infinity'::real)) then
    raise exception 'panicBackend.invalid_location';
  end if;
  select * into v_settings from public.estate_settings where estate_id = v_estate;
  if (select count(*) from public.panic_events e
    where e.estate_id = v_estate and e.triggered_by = v_user and e.triggered_at > now() - interval '1 hour'
  ) >= coalesce(v_settings.panic_max_per_hour, 3) then
    raise exception 'panicBackend.rate_limit';
  end if;
  insert into public.panic_events (
    estate_id, unit_id, block_id, rt_id, triggered_by, lat, lng, accuracy_m, cancel_window_ends_at
  ) values (
    v_estate, v_unit.id, v_unit.block_id, v_unit.rt_id, v_user, p_lat, p_lng, p_accuracy,
    now() + make_interval(secs => coalesce(v_settings.panic_neighbor_delay_seconds, 10))
  ) returning * into v_event;
  perform private.write_panic_event_log(v_event, 'triggered');
  v_result := jsonb_build_object('id', v_event.id, 'cancel_window_ends_at', v_event.cancel_window_ends_at,
    'security_phone', v_settings.security_post_phone);
  if p_client_request_id is not null then
    insert into private.idempotency_keys (key, user_id, rpc, result)
    values (p_client_request_id, v_user, 'trigger_panic', v_result);
  end if;
  return v_result;
end;
$$;

create function public.set_panic_type(p_id uuid, p_type public.panic_type)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.panic_events;
begin
  update public.panic_events set type = p_type
  where id = p_id and estate_id = private.estate_id() and triggered_by = auth.uid()
    and status in ('active', 'acknowledged') and p_type is not null
  returning * into v_event;
  if not found then raise exception 'panicBackend.invalid_state'; end if;
  perform private.write_panic_event_log(v_event, 'type_changed', p_type::text);
end;
$$;

create function public.cancel_panic(p_id uuid, p_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.panic_events;
  v_users uuid[];
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_event from public.panic_events
  where id = p_id and estate_id = private.estate_id() and triggered_by = auth.uid() for update;
  if not found then raise exception 'common.forbidden' using errcode = '42501'; end if;
  if v_event.status = 'cancelled' then return; end if;
  if v_event.status <> 'active' then raise exception 'panicBackend.invalid_state'; end if;
  if now() > v_event.cancel_window_ends_at and v_reason is null then
    raise exception 'panicBackend.reason_required';
  end if;
  update public.panic_events set status = 'cancelled', cancelled_at = now(), cancel_reason = v_reason
  where id = v_event.id and estate_id = v_event.estate_id;
  perform private.write_panic_event_log(v_event, 'cancelled', v_reason);
  select array_agg(user_id) into v_users from public.panic_recipients
  where estate_id = v_event.estate_id and panic_event_id = v_event.id;
  perform private.notify_users(v_event.estate_id, v_users, 'panic', 'Sinyal darurat dibatalkan',
    coalesce(v_reason, 'Pengirim membatalkan sinyal darurat.'), '/darurat/' || v_event.id,
    jsonb_build_object('event_id', v_event.id), 'high', false);
end;
$$;

create function public.acknowledge_panic(p_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.panic_events;
begin
  if not private.panic_response_role() then raise exception 'common.forbidden' using errcode = '42501'; end if;
  update public.panic_events set status = 'acknowledged', acknowledged_by = auth.uid(), acknowledged_at = now()
  where id = p_id and estate_id = private.estate_id() and status = 'active'
  returning * into v_event;
  if found then
    perform private.write_panic_event_log(v_event, 'acknowledged');
  else
    select * into v_event from public.panic_events
    where id = p_id and estate_id = private.estate_id() and status = 'acknowledged';
    if not found then raise exception 'panicBackend.invalid_state'; end if;
  end if;
  return jsonb_build_object('acknowledged_by_name', (
    select full_name from public.profiles where id = v_event.acknowledged_by and estate_id = v_event.estate_id
  ));
end;
$$;

create function public.join_panic_response(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.panic_events;
begin
  select * into v_event from public.panic_events
  where id = p_id and estate_id = private.estate_id() and status in ('active','acknowledged') for update;
  if not found or v_event.triggered_by = auth.uid() or not private.panic_is_recipient(v_event.estate_id, v_event.id) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  insert into public.panic_event_logs (estate_id, panic_event_id, actor_id, action)
  values (v_event.estate_id, v_event.id, auth.uid(), 'helping')
  on conflict (panic_event_id, actor_id) where action = 'helping' do nothing;
end;
$$;

create function public.resolve_panic(p_id uuid, p_outcome public.panic_status, p_note text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.panic_events;
  v_users uuid[];
  v_note text := nullif(btrim(p_note), '');
begin
  if p_outcome is null or p_outcome not in ('resolved', 'false_alarm') or v_note is null then
    raise exception 'panicBackend.reason_required';
  end if;
  select * into v_event from public.panic_events where id = p_id and estate_id = private.estate_id() for update;
  if not found or (not private.panic_can_manage() and not (
    private.panic_response_role() and v_event.acknowledged_by is not distinct from auth.uid()
  )) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if v_event.status = p_outcome then return; end if;
  if v_event.status not in ('active','acknowledged') or (v_event.status = 'active' and p_outcome = 'false_alarm') then
    raise exception 'panicBackend.invalid_state';
  end if;
  update public.panic_events set status = p_outcome, resolved_by = auth.uid(), resolved_at = now(), resolution_note = v_note
  where id = v_event.id and estate_id = v_event.estate_id;
  perform private.write_panic_event_log(v_event, p_outcome::text, v_note);
  perform private.notify_users(v_event.estate_id, array[v_event.triggered_by], 'panic', 'Sinyal darurat ditutup',
    'Petugas sudah mencatat hasil penanganan.', '/darurat/' || v_event.id,
    jsonb_build_object('event_id', v_event.id), 'high', false);
  if p_outcome = 'false_alarm' and (
    select count(*) from public.panic_events where estate_id = v_event.estate_id and triggered_by = v_event.triggered_by
      and status = 'false_alarm' and resolved_at >= now() - interval '30 days'
  ) >= 2 then
    select array_agg(user_id) into v_users from public.user_roles
    where estate_id = v_event.estate_id and rt_id = v_event.rt_id and role = 'ketua_rt' and revoked_at is null;
    perform private.notify_users(v_event.estate_id, v_users, 'panic', 'Alarm palsu berulang',
      'Ada dua atau lebih alarm palsu dari akun yang sama dalam 30 hari.', '/admin/panic?incident=' || v_event.id,
      jsonb_build_object('event_id', v_event.id), 'high', false);
  end if;
end;
$$;

create function public.mark_panic_seen(p_id uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.panic_recipients set seen_at = now()
  where estate_id = private.estate_id() and panic_event_id = p_id and user_id = auth.uid() and seen_at is null
$$;

create function public.get_panic_event(p_id uuid)
returns table (
  id uuid, unit_label text, rt_number integer, block_code text,
  type public.panic_type, status public.panic_status, triggered_at timestamptz,
  cancel_window_ends_at timestamptz, neighbors_notified_at timestamptz, escalated_at timestamptz,
  acknowledged_by_name text, reporter_name text, reporter_phone text, lat double precision, lng double precision,
  security_phone text, can_cancel boolean, can_set_type boolean, can_acknowledge boolean, can_help boolean,
  can_resolve boolean, map_image_path text, map_x numeric, map_y numeric,
  resolution_note text, cancel_reason text, acknowledged_at timestamptz, resolved_at timestamptz, cancelled_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select e.id, u.label, r.number::integer, b.code, e.type, e.status, e.triggered_at, e.cancel_window_ends_at,
    e.neighbors_notified_at, e.escalated_at, responder.full_name,
    case when access.details then reporter.full_name end,
    case when access.details then reporter.phone end,
    case when access.details then e.lat end, case when access.details then e.lng end,
    settings.security_post_phone,
    e.triggered_by = auth.uid() and e.status = 'active',
    e.triggered_by = auth.uid() and e.status in ('active','acknowledged'),
    private.panic_response_role() and e.status = 'active',
    e.triggered_by <> auth.uid() and e.status in ('active','acknowledged')
      and private.panic_is_recipient(e.estate_id, e.id),
    e.status in ('active','acknowledged') and (
      private.panic_can_manage() or (private.panic_response_role() and e.acknowledged_by = auth.uid())
    ),
    case when access.details then b.map_image_path end,
    case when access.details then u.map_x end, case when access.details then u.map_y end,
    e.resolution_note, e.cancel_reason, e.acknowledged_at, e.resolved_at, e.cancelled_at
  from public.panic_events e
  join public.units u on u.id = e.unit_id and u.estate_id = e.estate_id
  join public.rts r on r.id = e.rt_id and r.estate_id = e.estate_id
  join public.blocks b on b.id = e.block_id and b.estate_id = e.estate_id
  left join public.profiles reporter on reporter.id = e.triggered_by and reporter.estate_id = e.estate_id
  left join public.profiles responder on responder.id = e.acknowledged_by and responder.estate_id = e.estate_id
  left join public.estate_settings settings on settings.estate_id = e.estate_id
  cross join lateral (select (
    e.triggered_by = auth.uid() or private.panic_response_role() or private.panic_board_access()
    or private.panic_is_recipient(e.estate_id, e.id)
  ) as details) access
  where e.id = p_id and private.can_read_panic_event(e.estate_id, e.id)
$$;

create function public.list_panic_events(
  p_before timestamptz default null, p_limit integer default 20,
  p_open_only boolean default false, p_before_id uuid default null
) returns table (
  id uuid, unit_label text, rt_number integer, block_code text,
  type public.panic_type, status public.panic_status, triggered_at timestamptz, acknowledged_by_name text
)
language sql stable security definer set search_path = ''
as $$
  select e.id, u.label, r.number::integer, b.code, e.type, e.status, e.triggered_at, responder.full_name
  from public.panic_events e
  join public.units u on u.id = e.unit_id and u.estate_id = e.estate_id
  join public.rts r on r.id = e.rt_id and r.estate_id = e.estate_id
  join public.blocks b on b.id = e.block_id and b.estate_id = e.estate_id
  left join public.profiles responder on responder.id = e.acknowledged_by and responder.estate_id = e.estate_id
  where e.estate_id = private.estate_id()
    and (p_open_only is not true or e.status in ('active','acknowledged'))
    and (p_before is null or e.triggered_at < p_before
      or (e.triggered_at = p_before and p_before_id is not null and e.id < p_before_id))
    and private.can_read_panic_event(e.estate_id, e.id)
  order by e.triggered_at desc, e.id desc limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

revoke all on function public.trigger_panic(uuid, double precision, double precision, real, uuid),
  public.set_panic_type(uuid, public.panic_type), public.cancel_panic(uuid, text), public.acknowledge_panic(uuid),
  public.join_panic_response(uuid), public.resolve_panic(uuid, public.panic_status, text),
  public.mark_panic_seen(uuid), public.get_panic_event(uuid), public.list_panic_events(timestamptz, integer, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.trigger_panic(uuid, double precision, double precision, real, uuid),
  public.set_panic_type(uuid, public.panic_type), public.cancel_panic(uuid, text), public.acknowledge_panic(uuid),
  public.join_panic_response(uuid), public.resolve_panic(uuid, public.panic_status, text),
  public.mark_panic_seen(uuid), public.get_panic_event(uuid), public.list_panic_events(timestamptz, integer, boolean, uuid)
  to authenticated;
