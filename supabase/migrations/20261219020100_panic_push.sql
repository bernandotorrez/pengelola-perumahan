-- Emergency signals now also go out as push notifications. They were only queued in the app, so a
-- phone with the app closed never heard about a panic. Delivery happens as soon as the signal is
-- dispatched (request_push_dispatch calls the send-push Edge Function); the minute-by-minute cron
-- stays as a safety net for anything that fails.

create or replace function private.dispatch_panic_browser_stage(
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
    '/security/panic/' || v_event.id, v_data, 'critical', true);
  perform private.notify_users(v_event.estate_id, v_other, 'panic', v_title, v_body,
    '/darurat/' || v_event.id, v_data, 'critical', true);
  -- Push right away instead of waiting for the once-a-minute cron: seconds matter for an emergency.
  -- Quiet when the Vault is not configured, so local and unconfigured environments are unaffected.
  perform private.request_push_dispatch();
end;
$$;
