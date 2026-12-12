-- Migration 010400: Daily job creating routine maintenance tickets ahead of their due date
-- (docs/01 BR15.4, 07 §4 maintenance_schedule_tickets, T4.03)

create function private.run_maintenance_schedule_tickets(p_reference_date date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_run_id bigint;
  v_sched record;
  v_today date;
  v_ticket uuid;
  v_vendor uuid;
  v_assignee uuid;
  v_targets uuid[];
  v_count integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('maintenance_schedule_tickets', 'running')
  returning id into v_run_id;

  for v_sched in
    select s.id, s.estate_id, s.title, s.next_due_date, s.vendor_id, s.assignee_id, s.facility_id,
      f.name as facility_name, coalesce(e.timezone, 'Asia/Jakarta') as timezone
    from public.maintenance_schedules s
    join public.facilities f on f.id = s.facility_id and f.is_active
    join public.estates e on e.id = s.estate_id
    where s.is_active
      and s.next_due_date - s.lead_days <= coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date)
      and not exists (
        select 1 from public.maintenance_tickets t
        where t.schedule_id = s.id and t.status not in ('done','cancelled')
      )
    order by s.next_due_date, s.id
  loop
    v_today := coalesce(p_reference_date, (now() at time zone v_sched.timezone)::date);
    -- Drop a vendor or assignee that is no longer valid instead of blocking the whole ticket.
    v_vendor := case when private.maintenance_refs_valid(v_sched.estate_id, null, v_sched.vendor_id, null)
      then v_sched.vendor_id end;
    v_assignee := case when private.maintenance_refs_valid(v_sched.estate_id, null, null, v_sched.assignee_id)
      then v_sched.assignee_id end;

    insert into public.maintenance_tickets (estate_id, facility_id, schedule_id, title, description, priority,
      assignee_id, vendor_id, scheduled_at, created_by)
    values (v_sched.estate_id, v_sched.facility_id, v_sched.id, v_sched.title,
      'Perawatan rutin ' || v_sched.facility_name || '. Jatuh tempo ' || to_char(v_sched.next_due_date, 'DD-MM-YYYY') || '.',
      'medium', v_assignee, v_vendor,
      (v_sched.next_due_date + time '08:00') at time zone v_sched.timezone, null)
    on conflict (schedule_id) where schedule_id is not null and status not in ('done','cancelled') do nothing
    returning id into v_ticket;
    continue when v_ticket is null;

    insert into public.ticket_events (estate_id, ticket_id, actor_id, from_status, to_status, note)
    values (v_sched.estate_id, v_ticket, null, null, 'open', 'Dibuat otomatis dari jadwal perawatan rutin');

    v_targets := private.board_user_ids(v_sched.estate_id, array['sekretaris']::public.app_role[])
      || case when v_assignee is not null then array[v_assignee] else '{}'::uuid[] end;
    perform private.notify_users(v_sched.estate_id, v_targets, 'system',
      'Perawatan rutin segera jatuh tempo: ' || v_sched.title,
      'Jatuh tempo ' || to_char(v_sched.next_due_date, 'DD-MM-YYYY') || ' - ' || v_sched.facility_name,
      '/admin/maintenance/' || v_ticket,
      jsonb_build_object('ticket_id', v_ticket, 'schedule_id', v_sched.id, 'due_date', v_sched.next_due_date));
    v_count := v_count + 1;
  end loop;

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_count where id = v_run_id;
  return v_count;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;
revoke all on function private.run_maintenance_schedule_tickets(date) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'maintenance_schedule_tickets') then
      perform cron.unschedule('maintenance_schedule_tickets');
    end if;
    -- 03:00 WIB
    perform cron.schedule('maintenance_schedule_tickets', '0 20 * * *',
      'select private.run_maintenance_schedule_tickets();');
  end if;
end;
$$;
