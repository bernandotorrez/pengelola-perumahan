-- Migration 003300: Automated daily billing_reminders cron job (docs/07 §4-5, T1.25)

create or replace function private.run_billing_reminders(p_reference_date date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_estate record;
  v_today date;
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
  insert into public.job_runs (job_name, status)
  values ('billing_reminders', 'running')
  returning id into v_run_id;

  for v_estate in
    select e.id, e.timezone
    from public.estates e
  loop
    v_today := coalesce(
      p_reference_date,
      (now() at time zone coalesce(v_estate.timezone, 'Asia/Jakarta'))::date
    );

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
      where b.estate_id = v_estate.id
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
          v_estate.id,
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
      where b.estate_id = v_estate.id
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
          v_estate.id,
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
        where b.estate_id = v_estate.id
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
            v_estate.id,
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
  end loop;

  update public.job_runs
  set finished_at = now(),
      status = 'success',
      rows_affected = v_sent_count
  where id = v_run_id;

  return v_sent_count;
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
revoke execute on function private.run_billing_reminders(date) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'billing_reminders') then
      perform cron.unschedule('billing_reminders');
    end if;
    perform cron.schedule(
      'billing_reminders',
      '0 1 * * *',
      'select private.run_billing_reminders();'
    );
  end if;
end $$;
