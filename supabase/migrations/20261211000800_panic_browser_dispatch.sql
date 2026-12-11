create function private.get_panic_dispatch_targets(p_event_id uuid, p_stage public.panic_stage)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  with event as (
    select id, estate_id, rt_id, block_id, triggered_by from public.panic_events where id = p_event_id
  ), staff as (
    select e.estate_id, ur.user_id, ur.role, ur.rt_id
    from event e join public.user_roles ur on ur.estate_id = e.estate_id
    join public.profiles pr on pr.id = ur.user_id and pr.estate_id = e.estate_id
    where ur.revoked_at is null
  ), on_duty as (
    select s.user_id from public.v_security_on_duty s
    join staff sr on sr.estate_id = s.estate_id and sr.user_id = s.user_id and sr.role = 'security'
  ), candidates as (
    select d.user_id from on_duty d where p_stage = 'initial'
    union
    select s.user_id from staff s join event e on e.estate_id = s.estate_id
    where p_stage = 'initial' and (
      (s.role = 'ketua_rt' and s.rt_id = e.rt_id) or
      (s.role in ('security','koordinator_security') and not exists (select 1 from on_duty))
    )
    union
    select r.user_id
    from event e
    join public.units u on u.estate_id = e.estate_id and u.block_id = e.block_id
    join public.households h on h.estate_id = e.estate_id and h.unit_id = u.id and h.status = 'verified'
    join public.residents r on r.estate_id = e.estate_id and r.household_id = h.id and r.is_active
    join public.profiles p on p.estate_id = e.estate_id and p.id = r.user_id
    where p_stage = 'neighbors' and r.user_id <> e.triggered_by
    union
    select s.user_id from staff s
    where p_stage = 'escalation' and s.role in ('security','koordinator_security','ketua_rw','super_admin')
  )
  select coalesce(array_agg(c.user_id order by c.user_id), '{}'::uuid[]) from candidates c
  where not exists (
    select 1 from public.panic_recipients r
    join event e on e.estate_id = r.estate_id and e.id = r.panic_event_id
    where r.user_id = c.user_id
  )
$$;

create function private.dispatch_panic_browser_stage(
  p_event_id uuid, p_stage public.panic_stage, p_at timestamptz
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.panic_events;
  v_recipients uuid[];
  v_security uuid[];
  v_other uuid[];
  v_unit_label text;
  v_escalation_seconds integer;
  v_title text;
  v_body text;
  v_data jsonb;
begin
  select * into v_event from public.panic_events
  where id = p_event_id and status in ('active','acknowledged') for update;
  if not found then return; end if;

  if p_stage = 'initial' then
    if exists (
      select 1 from public.panic_recipients where estate_id = v_event.estate_id and panic_event_id = v_event.id
    ) then return; end if;
  elsif p_stage = 'neighbors' then
    if v_event.neighbors_notified_at is not null or p_at < v_event.cancel_window_ends_at then return; end if;
    update public.panic_events set neighbors_notified_at = p_at
    where estate_id = v_event.estate_id and id = v_event.id;
    perform private.write_panic_event_log(v_event, 'neighbors_notified');
  elsif p_stage = 'escalation' then
    select panic_escalation_seconds into v_escalation_seconds from public.estate_settings
    where estate_id = v_event.estate_id;
    if v_event.status <> 'active' or v_event.escalated_at is not null
      or p_at < v_event.triggered_at + make_interval(secs => coalesce(v_escalation_seconds, 60)) then return;
    end if;
    update public.panic_events set escalated_at = p_at where estate_id = v_event.estate_id and id = v_event.id;
    perform private.write_panic_event_log(v_event, 'escalated');
  end if;

  with inserted as (
    insert into public.panic_recipients (estate_id, panic_event_id, user_id, stage, notified_at)
    select v_event.estate_id, v_event.id, user_id, p_stage, p_at
    from unnest(private.get_panic_dispatch_targets(v_event.id, p_stage)) user_id
    on conflict (panic_event_id, user_id) do nothing
    returning user_id
  )
  select array_agg(user_id) into v_recipients from inserted;
  if v_recipients is null then return; end if;
  if p_stage = 'initial' then perform private.write_panic_event_log(v_event, 'initial_notified'); end if;

  select label into v_unit_label from public.units where estate_id = v_event.estate_id and id = v_event.unit_id;
  v_title := case when p_stage = 'escalation' then 'Darurat belum ditangani' else 'Sinyal darurat' end;
  v_body := format('Sinyal darurat dari rumah %s. Buka detail untuk melihat status.', v_unit_label);
  v_data := jsonb_build_object('event_id', v_event.id, 'stage', p_stage);

  select array_agg(recipient.user_id) filter (where recipient.is_security),
    array_agg(recipient.user_id) filter (where not recipient.is_security)
  into v_security, v_other
  from (
    select user_id, exists (
      select 1 from public.user_roles ur where ur.estate_id = v_event.estate_id
        and ur.user_id = recipients.user_id and ur.revoked_at is null and ur.role in ('security','koordinator_security')
    ) as is_security
    from unnest(v_recipients) recipients(user_id)
  ) recipient;

  perform private.notify_users(v_event.estate_id, v_security, 'panic', v_title, v_body,
    '/security/panic/' || v_event.id, v_data, 'critical', false);
  perform private.notify_users(v_event.estate_id, v_other, 'panic', v_title, v_body,
    '/darurat/' || v_event.id, v_data, 'critical', false);
end;
$$;

create function private.enqueue_panic_dispatch()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.dispatch_panic_browser_stage(new.id, 'initial', new.triggered_at);
  return new;
end;
$$;
create trigger panic_dispatch after insert on public.panic_events
  for each row execute function private.enqueue_panic_dispatch();

create function private.process_panic_browser_watchdog(p_at timestamptz default clock_timestamp())
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select e.id from public.panic_events e
    left join public.estate_settings settings on settings.estate_id = e.estate_id
    where e.status in ('active','acknowledged') and (
      (e.neighbors_notified_at is null and p_at >= e.cancel_window_ends_at)
      or (e.status = 'active' and e.escalated_at is null
        and p_at >= e.triggered_at + make_interval(secs => coalesce(settings.panic_escalation_seconds, 60)))
      or (p_at >= e.triggered_at + interval '15 seconds' and not exists (
        select 1 from public.panic_recipients r where r.estate_id = e.estate_id and r.panic_event_id = e.id
      ))
    )
    order by e.triggered_at limit 100 for update of e skip locked
  loop
    perform private.dispatch_panic_browser_stage(v_id, 'initial', p_at);
    perform private.dispatch_panic_browser_stage(v_id, 'neighbors', p_at);
    perform private.dispatch_panic_browser_stage(v_id, 'escalation', p_at);
  end loop;
end;
$$;

revoke all on function private.get_panic_dispatch_targets(uuid, public.panic_stage),
  private.dispatch_panic_browser_stage(uuid, public.panic_stage, timestamptz), private.enqueue_panic_dispatch(),
  private.process_panic_browser_watchdog(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('panic_browser_watchdog', '5 seconds', 'select private.process_panic_browser_watchdog()');
  end if;
end;
$$;
