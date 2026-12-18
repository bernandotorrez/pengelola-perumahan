create function private.notify_community_event_created()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_timezone text;
  v_users uuid[];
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

  select array_agg(distinct p.id) into v_users
  from public.profiles p
  join public.residents r on r.estate_id = p.estate_id and r.user_id = p.id and r.is_active
  join public.households h on h.estate_id = r.estate_id and h.id = r.household_id and h.status = 'verified'
  join public.units u on u.estate_id = h.estate_id and u.id = h.unit_id
  where p.estate_id = v_event.estate_id and p.anonymized_at is null
    and (v_event.audience_type = 'all' or (
      v_event.audience_type = 'rts' and u.rt_id = any(v_event.audience_rt_ids)
    ));

  perform private.notify_users(v_event.estate_id, v_users, 'event',
    case when v_event.series_id is null then 'Kegiatan warga baru' else 'Kegiatan rutin baru' end,
    v_event.title || ' · ' || to_char(v_event.start_at at time zone coalesce(v_timezone, 'Asia/Jakarta'), 'DD/MM HH24:MI'),
    '/kegiatan/' || v_event.id, jsonb_build_object('event_id', v_event.id));
  return null;
end;
$$;
revoke all on function private.notify_community_event_created() from public, anon, authenticated;

create trigger event_notify_created after insert on public.events
for each row when (new.kind = 'community_activity' and new.status = 'scheduled'
  and new.series_id is null and new.start_at >= now())
execute function private.notify_community_event_created();

-- PostgreSQL runs triggers of the same kind in name order.
create trigger event_series_send_created_notice after insert on public.event_series
for each row when (new.is_active)
execute function private.notify_community_event_created();
