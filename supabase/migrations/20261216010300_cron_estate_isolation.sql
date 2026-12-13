-- Migration 20261216010300: one estate must never stop the others (multi-estate cron isolation, T5.04).
--
-- Until now every cron that walks the estates (or the rows of all estates) ran in a single transaction: one
-- failing estate rolled the whole run back for everybody, and the "failed" job_runs row was rolled back with it
-- because the function re-raised. Each estate (or each row, for jobs that scan all estates at once) now runs in
-- its own BEGIN ... EXCEPTION block, which is a savepoint. A failure is swallowed, the savepoint rolls back only
-- that unit of work, and private.log_estate_job_failure() records the estate id in job_runs.
--
-- Behaviour for a healthy estate is unchanged. Also in this migration:
--   * job_runs: SELECT limited to the caller's own estate (it had no estate filter) + a per-estate index
--   * private.purge_old_job_runs(): job_runs had no retention and the failure rows add to it
--   * the jobs whose output only matters to live users (monthly bills, reminders, security alerts) skip
--     inactive estates; retention/housekeeping jobs still cover them

-- 1. job_runs: scope + index + helper + retention -------------------------------------------------------
drop policy job_runs_select on public.job_runs;
create policy job_runs_select on public.job_runs for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.has_role('super_admin'))
  );

create index job_runs_estate_time_idx on public.job_runs (estate_id, started_at desc)
  where estate_id is not null;

-- Records one failed unit of work. The same error for the same job and estate is written at most once per 30
-- minutes so a poison row in a job that runs every few seconds cannot flood the table.
create function private.log_estate_job_failure(p_job text, p_estate_id uuid, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.job_runs (job_name, estate_id, finished_at, status, error)
  select p_job, p_estate_id, now(), 'failed', left(p_error, 500)
  where not exists (
    select 1 from public.job_runs j
    where j.job_name = p_job
      and j.estate_id is not distinct from p_estate_id
      and j.status = 'failed'
      and j.error = left(p_error, 500)
      and j.started_at > now() - interval '30 minutes'
  )
$$;
revoke all on function private.log_estate_job_failure(text, uuid, text) from public, anon, authenticated;

create function private.purge_old_job_runs(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  delete from public.job_runs where started_at < p_at - interval '90 days';
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke all on function private.purge_old_job_runs(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('job_runs_retention', '40 21 * * 0', 'select private.purge_old_job_runs()');
  end if;
end;
$$;

-- 2. Monthly bills ----------------------------------------------------------------------------------------
create or replace function private.cron_generate_monthly_bills()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_est record;
  v_local_today date;
  v_total integer := 0;
  v_failed integer := 0;
begin
  insert into public.job_runs (job_name, status)
  values ('generate_monthly_bills', 'running')
  returning id into v_run_id;

  for v_est in select e.id, e.timezone from public.estates e where e.is_active order by e.id loop
    begin
      v_local_today := (now() at time zone v_est.timezone)::date;
      if extract(day from v_local_today) = 1 then
        v_total := v_total + public.generate_monthly_bills(v_est.id, date_trunc('month', v_local_today)::date);
      end if;
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('generate_monthly_bills', v_est.id, sqlerrm);
    end;
  end loop;

  update public.job_runs
  set finished_at = now(),
      status = case when v_failed = 0 then 'success' else 'failed' end,
      rows_affected = v_total,
      error = case when v_failed > 0 then v_failed || ' estate(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;

  return v_total;
end;
$$;

-- 3. Billing reminders ------------------------------------------------------------------------------------
-- The body of the old per-estate loop, unchanged apart from taking the estate and "today" as parameters.
create function private.run_billing_reminders_for_estate(p_estate_id uuid, p_today date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := p_today;
  v_bill record;
  v_overdue record;
  v_uids uuid[];
  v_new_uids uuid[];
  v_uid uuid;
  v_inserted_uid uuid;
  v_kind text;
  v_sent_count integer := 0;
  v_due_text text;
  v_amount_text text;
begin
  -- H-3 reminders (bill.due_soon)
  for v_bill in
    select
      b.id,
      b.unit_id,
      coalesce(
        nullif(b.description, ''),
        case when b.period is not null then 'IPL ' || to_char(b.period, 'MM/YYYY') else 'Tagihan' end
      ) as title,
      b.amount,
      b.due_date,
      u.label as unit_label
    from public.bills b
    join public.units u on u.id = b.unit_id and u.is_billable
    where b.estate_id = p_estate_id
      and b.status = 'unpaid'
      and b.due_date = v_today + 3
  loop
    v_kind := 'bill.due_soon:' || v_bill.id::text;
    v_uids := private.get_unit_bill_recipients(v_bill.unit_id);
    v_new_uids := array[]::uuid[];

    foreach v_uid in array coalesce(v_uids, array[]::uuid[])
    loop
      insert into private.sent_reminders (entity_id, user_id, kind)
      values (v_bill.id, v_uid, v_kind)
      on conflict (entity_id, user_id, kind) do nothing
      returning user_id into v_inserted_uid;

      if v_inserted_uid is not null then
        v_new_uids := array_append(v_new_uids, v_inserted_uid);
      end if;
    end loop;

    if coalesce(array_length(v_new_uids, 1), 0) > 0 then
      v_due_text := to_char(v_bill.due_date, 'DD-MM-YYYY');
      v_amount_text := trim(to_char(v_bill.amount, 'FM999G999G999G999'));
      v_sent_count := v_sent_count + private.notify_users(
        p_estate_id,
        v_new_uids,
        'billing',
        'Pengingat Tagihan IPL (H-3)',
        format('Tagihan %s (%s) sebesar Rp %s jatuh tempo pada %s.', v_bill.title, v_bill.unit_label, v_amount_text, v_due_text),
        '/tagihan',
        jsonb_build_object('event', 'bill.due_soon', 'bill_id', v_bill.id, 'unit_id', v_bill.unit_id),
        'normal',
        true
      );
    end if;
  end loop;

  -- H0 reminders (bill.due_today)
  for v_bill in
    select
      b.id,
      b.unit_id,
      coalesce(
        nullif(b.description, ''),
        case when b.period is not null then 'IPL ' || to_char(b.period, 'MM/YYYY') else 'Tagihan' end
      ) as title,
      b.amount,
      b.due_date,
      u.label as unit_label
    from public.bills b
    join public.units u on u.id = b.unit_id and u.is_billable
    where b.estate_id = p_estate_id
      and b.status = 'unpaid'
      and b.due_date = v_today
  loop
    v_kind := 'bill.due_today:' || v_bill.id::text;
    v_uids := private.get_unit_bill_recipients(v_bill.unit_id);
    v_new_uids := array[]::uuid[];

    foreach v_uid in array coalesce(v_uids, array[]::uuid[])
    loop
      insert into private.sent_reminders (entity_id, user_id, kind)
      values (v_bill.id, v_uid, v_kind)
      on conflict (entity_id, user_id, kind) do nothing
      returning user_id into v_inserted_uid;

      if v_inserted_uid is not null then
        v_new_uids := array_append(v_new_uids, v_inserted_uid);
      end if;
    end loop;

    if coalesce(array_length(v_new_uids, 1), 0) > 0 then
      v_amount_text := trim(to_char(v_bill.amount, 'FM999G999G999G999'));
      v_sent_count := v_sent_count + private.notify_users(
        p_estate_id,
        v_new_uids,
        'billing',
        'Tagihan IPL Jatuh Tempo Hari Ini',
        format('Tagihan %s (%s) sebesar Rp %s jatuh tempo hari ini.', v_bill.title, v_bill.unit_label, v_amount_text),
        '/tagihan',
        jsonb_build_object('event', 'bill.due_today', 'bill_id', v_bill.id, 'unit_id', v_bill.unit_id),
        'normal',
        true
      );
    end if;
  end loop;

  -- Day 20 monthly overdue summary (bill.overdue)
  if extract(day from v_today) = 20 then
    v_kind := 'bill.overdue:' || to_char(v_today, 'YYYY-MM');
    for v_overdue in
      select
        b.unit_id,
        u.label as unit_label,
        count(*)::int as overdue_count,
        sum(b.amount)::bigint as total_amount
      from public.bills b
      join public.units u on u.id = b.unit_id and u.is_billable
      where b.estate_id = p_estate_id
        and b.status = 'unpaid'
        and b.due_date < v_today
      group by b.unit_id, u.label
    loop
      v_uids := private.get_unit_bill_recipients(v_overdue.unit_id);
      v_new_uids := array[]::uuid[];

      foreach v_uid in array coalesce(v_uids, array[]::uuid[])
      loop
        insert into private.sent_reminders (entity_id, user_id, kind)
        values (v_overdue.unit_id, v_uid, v_kind)
        on conflict (entity_id, user_id, kind) do nothing
        returning user_id into v_inserted_uid;

        if v_inserted_uid is not null then
          v_new_uids := array_append(v_new_uids, v_inserted_uid);
        end if;
      end loop;

      if coalesce(array_length(v_new_uids, 1), 0) > 0 then
        v_amount_text := trim(to_char(v_overdue.total_amount, 'FM999G999G999G999'));
        v_sent_count := v_sent_count + private.notify_users(
          p_estate_id,
          v_new_uids,
          'billing',
          'Pengingat Tunggakan IPL',
          format('Rumah %s memiliki %s tagihan IPL melewati jatuh tempo dengan total Rp %s.', v_overdue.unit_label, v_overdue.overdue_count, v_amount_text),
          '/tagihan',
          jsonb_build_object('event', 'bill.overdue', 'unit_id', v_overdue.unit_id, 'overdue_count', v_overdue.overdue_count, 'total_amount', v_overdue.total_amount),
          'normal',
          true
        );
      end if;
    end loop;
  end if;
  return v_sent_count;
end;
$$;
revoke all on function private.run_billing_reminders_for_estate(uuid, date) from public, anon, authenticated;

create or replace function private.run_billing_reminders(p_reference_date date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_estate record;
  v_sent_count integer := 0;
  v_failed integer := 0;
begin
  insert into public.job_runs (job_name, status)
  values ('billing_reminders', 'running')
  returning id into v_run_id;

  for v_estate in select e.id, e.timezone from public.estates e where e.is_active order by e.id loop
    begin
      v_sent_count := v_sent_count + private.run_billing_reminders_for_estate(
        v_estate.id,
        coalesce(p_reference_date, (now() at time zone coalesce(v_estate.timezone, 'Asia/Jakarta'))::date)
      );
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('billing_reminders', v_estate.id, sqlerrm);
    end;
  end loop;

  update public.job_runs
  set finished_at = now(),
      status = case when v_failed = 0 then 'success' else 'failed' end,
      rows_affected = v_sent_count,
      error = case when v_failed > 0 then v_failed || ' estate(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;

  return v_sent_count;
end;
$$;

-- 4. Security alerts (every 30 minutes) ---------------------------------------------------------------------
create or replace function private.run_security_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_estate record;
  v_alert record;
  v_new_uids uuid[];
  v_sent integer := 0;
  v_estate_sent integer;
  v_failed integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('security_alerts', 'running') returning id into v_run_id;

  for v_estate in select e.id from public.estates e where e.is_active order by e.id loop
    begin
      v_estate_sent := 0;
      for v_alert in
        select a.*, coalesce(p.full_name, 'Pengguna') as actor_name
        from private.compute_security_alerts(v_estate.id, 2) a
        left join public.profiles p on p.id = a.actor_id
      loop
        with ins as (
          insert into private.sent_reminders (entity_id, user_id, kind)
          select md5(v_alert.alert_key)::uuid, ur.user_id, 'security.alert'
          from public.user_roles ur
          where ur.estate_id = v_estate.id and ur.role = 'super_admin' and ur.revoked_at is null
          on conflict (entity_id, user_id, kind) do nothing
          returning user_id
        )
        select coalesce(array_agg(user_id), '{}'::uuid[]) into v_new_uids from ins;

        if cardinality(v_new_uids) > 0 then
          v_estate_sent := v_estate_sent + private.notify_users(
            v_estate.id,
            v_new_uids,
            'system',
            'Peringatan keamanan',
            format('%s: %s kejadian oleh %s pada %s.', private.security_alert_label(v_alert.kind),
              v_alert.event_count, v_alert.actor_name, to_char(v_alert.alert_date, 'DD-MM-YYYY')),
            '/admin/audit',
            jsonb_build_object('event', 'security.alert', 'kind', v_alert.kind, 'alert_key', v_alert.alert_key),
            'high',
            true
          );
        end if;
      end loop;
      v_sent := v_sent + v_estate_sent;
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('security_alerts', v_estate.id, sqlerrm);
    end;
  end loop;

  update public.job_runs
  set finished_at = now(),
      status = case when v_failed = 0 then 'success' else 'failed' end,
      rows_affected = v_sent,
      error = case when v_failed > 0 then v_failed || ' estate(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;
  return v_sent;
end;
$$;

-- 5. Visitor housekeeping (every 5 minutes) and visitor retention (monthly) ----------------------------------------
create or replace function private.visitor_housekeeping()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid;
  v_log uuid;
  v_users uuid[];
begin
  for v_estate in select e.id from public.estates e order by e.id loop
    begin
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
    exception when others then
      perform private.log_estate_job_failure('visitor_housekeeping', v_estate, sqlerrm);
    end;
  end loop;
end;
$$;

create or replace function private.anonymize_visitor_logs(p_at timestamptz default now())
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_estate uuid;
  v_count integer := 0;
  v_estate_count integer;
  v_updated integer;
  v_cutoff timestamptz := p_at - interval '12 months';
begin
  -- Retention is a legal duty: inactive estates are included on purpose.
  for v_estate in select e.id from public.estates e order by e.id loop
    begin
      v_estate_count := 0;
      with expired as (
        select id, estate_id, photo_path from public.visitor_logs
        where estate_id = v_estate and created_at < v_cutoff and anonymized_at is null
        for update
      ), queued as (
        insert into private.retired_visitor_photos (estate_id, object_path)
        select distinct e.estate_id, e.photo_path from expired e
        where private.is_visitor_photo(e.photo_path) and split_part(e.photo_path, '/', 1) = e.estate_id::text
          and not exists (
            select 1 from public.visitor_logs as newer
            where newer.estate_id = e.estate_id and newer.photo_path = e.photo_path and newer.created_at >= v_cutoff
          )
        on conflict (object_path) do nothing
      )
      update public.visitor_logs l
      set visitor_name = null, visitor_phone = null, vehicle_plate = null,
        purpose = null, notes = null, photo_path = null, watchlist_id = null, anonymized_at = p_at
      from expired e where e.id = l.id and e.estate_id = l.estate_id;
      get diagnostics v_updated = row_count;
      v_estate_count := v_updated;

      update public.visitor_passes
      set visitor_name = 'Tamu', visitor_phone = null, vehicle_plate = null, purpose = null,
        status = case when status = 'active' then 'expired'::public.visitor_pass_status else status end
      where estate_id = v_estate and valid_until < v_cutoff and (
        visitor_name <> 'Tamu' or visitor_phone is not null or vehicle_plate is not null
        or purpose is not null or status = 'active'
      );

      delete from public.notifications
      where estate_id = v_estate and category = 'visitor' and created_at < p_at - interval '6 months';

      v_count := v_count + v_estate_count;
    exception when others then
      perform private.log_estate_job_failure('visitor_data_retention', v_estate, sqlerrm);
    end;
  end loop;
  return v_count;
end;
$$;

-- 6. Jobs that scan the rows of every estate at once ------------------------------------------------------
-- A poison row used to block the job for everybody (for example one scheduled announcement whose audience query
-- failed stopped every other estate's announcements, every minute). Each row now has its own savepoint.
create or replace function private.publish_due_announcements()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_ann public.announcements;
  v_uids uuid[];
  v_count integer := 0;
  v_expired_count integer := 0;
  v_failed integer := 0;
begin
  insert into public.job_runs (job_name, status)
  values ('publish_due_announcements', 'running')
  returning id into v_run_id;

  for v_ann in
    select *
    from public.announcements
    where status = 'scheduled'
      and publish_at is not null
      and publish_at <= now()
    order by publish_at asc
    for update skip locked
  loop
    begin
      update public.announcements
      set status = 'published',
          published_at = coalesce(published_at, now()),
          updated_at = now()
      where id = v_ann.id;

      if v_ann.send_push or v_ann.category = 'emergency' then
        v_uids := private.resolve_announcement_user_ids(v_ann);
        perform private.notify_users(
          v_ann.estate_id,
          v_uids,
          'announcement',
          v_ann.title,
          left(regexp_replace(v_ann.body_md, '[#*_`>\[\]]', '', 'g'), 140),
          '/info/' || v_ann.id::text,
          jsonb_build_object('announcement_id', v_ann.id),
          case when v_ann.category = 'emergency' then 'high' else 'normal' end,
          true
        );
      end if;

      v_count := v_count + 1;
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('publish_due_announcements', v_ann.estate_id, sqlerrm);
    end;
  end loop;

  with archived as (
    update public.announcements
    set status = 'archived',
        is_pinned = false,
        pinned_at = null,
        updated_at = now()
    where status = 'published'
      and expires_at is not null
      and expires_at <= now()
    returning id
  )
  select count(*)::int into v_expired_count from archived;

  update public.job_runs
  set finished_at = now(),
      status = case when v_failed = 0 then 'success' else 'failed' end,
      rows_affected = v_count + v_expired_count,
      error = case when v_failed > 0 then v_failed || ' announcement(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;

  return v_count + v_expired_count;
exception when others then
  if v_run_id is not null then
    update public.job_runs
    set finished_at = now(),
        status = 'failed',
        error = sqlerrm
    where id = v_run_id;
  end if;
  raise;
end;
$$;

create or replace function private.run_vendor_contract_reminders(p_reference_date date default null)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_run_id bigint;
  v_contract record;
  v_count integer := 0;
  v_failed integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('vendor_contract_reminders', 'running')
  returning id into v_run_id;

  update public.vendor_contracts c set status = 'expired'
  from public.estates e
  where e.id = c.estate_id and c.status = 'active' and c.end_date is not null
    and c.end_date < coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date);

  for v_contract in
    select c.id, c.estate_id, c.title, c.end_date, c.vendor_id, v.name as vendor_name,
      coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date) as today
    from public.vendor_contracts c
    join public.vendors v on v.id = c.vendor_id
    join public.estates e on e.id = c.estate_id
    where c.status = 'active' and c.end_date is not null and c.reminder_sent_at is null
      and c.end_date >= coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date)
      and c.end_date - c.reminder_days <= coalesce(p_reference_date, (now() at time zone coalesce(e.timezone, 'Asia/Jakarta'))::date)
    order by c.end_date, c.id
    for update of c skip locked
  loop
    begin
      perform private.notify_users(v_contract.estate_id,
        private.board_user_ids(v_contract.estate_id, array['sekretaris','ketua_rw']::public.app_role[]),
        'system', 'Kontrak vendor segera berakhir: ' || v_contract.vendor_name,
        v_contract.title || ' berakhir pada ' || to_char(v_contract.end_date, 'DD-MM-YYYY') || ' (' ||
          (v_contract.end_date - v_contract.today) || ' hari lagi).',
        '/admin/vendor/' || v_contract.vendor_id,
        jsonb_build_object('contract_id', v_contract.id, 'vendor_id', v_contract.vendor_id,
          'end_date', v_contract.end_date));
      update public.vendor_contracts set reminder_sent_at = now() where id = v_contract.id;
      v_count := v_count + 1;
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('vendor_contract_reminders', v_contract.estate_id, sqlerrm);
    end;
  end loop;

  update public.job_runs
  set finished_at = now(), status = case when v_failed = 0 then 'success' else 'failed' end, rows_affected = v_count,
    error = case when v_failed > 0 then v_failed || ' contract(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;
  return v_count;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

create or replace function private.run_maintenance_schedule_tickets(p_reference_date date default null)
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
  v_failed integer := 0;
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
    begin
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
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('maintenance_schedule_tickets', v_sched.estate_id, sqlerrm);
    end;
  end loop;

  update public.job_runs
  set finished_at = now(), status = case when v_failed = 0 then 'success' else 'failed' end, rows_affected = v_count,
    error = case when v_failed > 0 then v_failed || ' schedule(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;
  return v_count;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

create or replace function private.event_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_event record;
  v_users uuid[];
  v_count integer := 0;
begin
  for v_event in
    select e.id, e.estate_id, e.title, e.start_at, e.kind, x.timezone, reminder.kind as reminder_kind
    from public.events e join public.estates x on x.id = e.estate_id
    cross join (values ('event_day', interval '24 hours'), ('event_hour', interval '1 hour')) reminder(kind, delay)
    where e.status = 'scheduled' and e.rsvp_enabled and e.start_at > now()
      and e.start_at <= now() + reminder.delay and e.start_at > now() + reminder.delay - interval '15 minutes'
      and (e.kind = 'board_meeting' or reminder.kind = 'event_day')
  loop
    begin
      with sent as (
        insert into private.sent_reminders (entity_id, user_id, kind)
        select v_event.id, a.user_id, v_event.reminder_kind
        from public.event_attendees a join public.profiles p on p.id = a.user_id and p.estate_id = a.estate_id
        where a.event_id = v_event.id and a.estate_id = v_event.estate_id
          and (a.rsvp = 'yes' or (v_event.kind = 'board_meeting' and a.invited and a.rsvp is distinct from 'no'))
        on conflict do nothing returning user_id
      )
      select array_agg(user_id) into v_users from sent;

      v_count := v_count + private.notify_users(v_event.estate_id, v_users, 'event',
        case when v_event.reminder_kind = 'event_hour' then 'Rapat mulai dalam 1 jam' else 'Pengingat kegiatan besok' end,
        v_event.title || ' · ' || to_char(v_event.start_at at time zone v_event.timezone, 'DD/MM HH24:MI'),
        '/kegiatan/' || v_event.id, jsonb_build_object('event_id', v_event.id));
    exception when others then
      perform private.log_estate_job_failure('event_reminders', v_event.estate_id, sqlerrm);
    end;
  end loop;
  return v_count;
end;
$$;

create or replace function private.run_poll_schedule(p_at timestamptz default now())
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item record;
begin
  for v_item in select estate_id, id, status from public.polls
    where (status = 'draft' and auto_open and opens_at <= p_at and closes_at > p_at)
      or (status = 'open' and closes_at <= p_at)
    order by id for update skip locked
  loop
    begin
      if v_item.status = 'draft' then
        perform private.open_poll_at(v_item.estate_id, v_item.id, p_at);
      else
        perform private.close_poll_at(v_item.estate_id, v_item.id, null, p_at);
      end if;
    exception when others then
      perform private.log_estate_job_failure('open_close_polls', v_item.estate_id, sqlerrm);
    end;
  end loop;
end;
$$;

-- The cron path (no series id, no JWT) isolates each series. A caller refreshing their own series still gets the
-- error, so the UI can show it.
create or replace function public.generate_series_events(p_series_id uuid default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_series record;
  v_total integer := 0;
begin
  if auth.uid() is not null and (not private.aal2() or p_series_id is null or not exists (
    select 1 from public.event_series where id = p_series_id and estate_id = private.estate_id()
      and created_by = auth.uid() and private.can_create_event(kind, audience_type, audience_rt_ids)
  )) then
    raise exception 'series_refresh_forbidden' using errcode = '42501';
  end if;
  if auth.uid() is null and current_setting('role', true) in ('anon', 'authenticated') then
    raise exception 'series_refresh_forbidden' using errcode = '42501';
  end if;
  for v_series in select id, estate_id from public.event_series where is_active and (p_series_id is null or id = p_series_id)
  loop
    if p_series_id is not null then
      v_total := v_total + private.generate_event_series(v_series.id);
    else
      begin
        v_total := v_total + private.generate_event_series(v_series.id);
      exception when others then
        perform private.log_estate_job_failure('generate_series_events', v_series.estate_id, sqlerrm);
      end;
    end if;
  end loop;
  return v_total;
end;
$$;

-- Runs every 5 seconds and drives the panic escalation of every estate: one broken alarm must not hold back
-- the alarms of the others.
create or replace function private.process_panic_browser_watchdog(p_at timestamptz default clock_timestamp())
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_event record;
begin
  for v_event in
    select e.id, e.estate_id from public.panic_events e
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
    begin
      perform private.dispatch_panic_browser_stage(v_event.id, 'initial', p_at);
      perform private.dispatch_panic_browser_stage(v_event.id, 'neighbors', p_at);
      perform private.dispatch_panic_browser_stage(v_event.id, 'escalation', p_at);
    exception when others then
      perform private.log_estate_job_failure('panic_browser_watchdog', v_event.estate_id, sqlerrm);
    end;
  end loop;
end;
$$;

create or replace function private.mark_absent_security_shifts()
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
    begin
      select array_agg(user_id) into v_coordinators from public.user_roles
      where estate_id = v_estate and role = 'koordinator_security' and revoked_at is null;
      perform private.notify_users(v_estate, v_coordinators, 'security',
        'Shift tanpa absensi', 'Ada shift yang berakhir tanpa check-in.', '/admin/security/jadwal');
    exception when others then
      perform private.log_estate_job_failure('security_absent_check', v_estate, sqlerrm);
    end;
  end loop;
end;
$$;

create or replace function private.mark_asset_loans_overdue()
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_loan public.asset_loans;
  v_asset public.assets;
  v_count integer := 0;
begin
  for v_loan in
    update public.asset_loans l set status = 'overdue'
    where l.status = 'borrowed' and l.end_at < now() returning *
  loop
    begin
      select * into v_asset from public.assets a where a.estate_id = v_loan.estate_id and a.id = v_loan.asset_id;
      perform private.notify_asset_loan(v_loan, v_asset);
      v_count := v_count + 1;
    exception when others then
      perform private.log_estate_job_failure('asset_loans_overdue', v_loan.estate_id, sqlerrm);
    end;
  end loop;
  return v_count;
end;
$$;


-- A session that cannot be processed is logged and skipped; the cursor still moves past it so the scan never stalls.
create or replace function private.scan_login_devices()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cursor timestamptz;
  v_max timestamptz;
  v_session record;
  v_estate uuid;
  v_label text;
  v_fingerprint text;
  v_has_any boolean;
  v_privileged boolean;
  v_seen integer := 0;
  v_new integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('private.scan_login_devices', 0)) then
    return 0;
  end if;

  select last_session_at into v_cursor from private.login_device_scan_state where id;
  v_cursor := coalesce(v_cursor, now() - interval '1 hour');
  v_max := v_cursor;

  -- Two minutes of overlap cover sessions committed slightly out of order; every step below is idempotent.
  for v_session in
    select s.id, s.user_id, s.created_at, s.user_agent
    from auth.sessions s
    where s.created_at > v_cursor - interval '2 minutes'
    order by s.created_at, s.id
  loop
    v_seen := v_seen + 1;
    v_max := greatest(v_max, v_session.created_at);
    begin
      select p.estate_id into v_estate from public.profiles p
      where p.id = v_session.user_id and p.anonymized_at is null;
      if v_estate is null then
        continue;
      end if;

      v_label := private.login_device_label(v_session.user_agent);
      v_fingerprint := private.login_device_fingerprint(v_session.user_agent);

      update private.login_devices d
      set last_seen_at = greatest(d.last_seen_at, v_session.created_at)
      where d.user_id = v_session.user_id and d.fingerprint = v_fingerprint;
      if found then
        continue;
      end if;

      select exists (select 1 from private.login_devices d where d.user_id = v_session.user_id) into v_has_any;
      select exists (
        select 1 from public.user_roles ur
        where ur.user_id = v_session.user_id and ur.estate_id = v_estate and ur.revoked_at is null
          and ur.role in ('super_admin', 'ketua_rw', 'ketua_rt', 'bendahara', 'sekretaris', 'koordinator_security', 'security')
      ) into v_privileged;

      insert into private.login_devices (user_id, fingerprint, estate_id, label, first_seen_at, last_seen_at, is_baseline, alert)
      values (v_session.user_id, v_fingerprint, v_estate, v_label, v_session.created_at, v_session.created_at,
        not v_has_any, v_has_any and v_privileged);

      if v_has_any and v_privileged then
        v_new := v_new + private.notify_users(
          v_estate,
          array[v_session.user_id],
          'system',
          'Login baru dari perangkat ' || v_label,
          'Akun Anda masuk dari perangkat yang belum pernah dipakai sebelumnya. Jika ini bukan Anda, segera ganti kata sandi dan keluarkan sesi lain.',
          '/akun/keamanan',
          jsonb_build_object('event', 'security.new_device', 'device', v_label),
          'high',
          true
        );
      end if;
    exception when others then
      perform private.log_estate_job_failure('login_device_scan', v_estate, sqlerrm);
    end;
  end loop;

  update private.login_device_scan_state set last_session_at = v_max where id;
  -- Only notifications are worth a row; sessions that were merely re-read stay silent.
  if v_new > 0 then
    insert into public.job_runs (job_name, status, finished_at, rows_affected)
    values ('login_device_scan', 'success', now(), v_new);
  end if;
  return v_new;
end;
$$;

-- 7. Do not stack the estate-walking jobs on the same minute ---------------------------------------------------
-- billing_reminders and vendor_contract_reminders both ran at 01:00 UTC, and data_retention and
-- visitor_data_retention both at 20:30 UTC on the 1st. Each now has its own slot (cron.schedule replaces the
-- schedule of an existing job name). Measured cost is small (docs/runbooks/uji-beban.md), so nothing else needs
-- staggering at 30 estates.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('vendor_contract_reminders', '10 1 * * *', 'select private.run_vendor_contract_reminders();');
    perform cron.schedule('visitor_data_retention', '40 20 1 * *', 'select private.anonymize_visitor_logs()');
  end if;
end;
$$;
