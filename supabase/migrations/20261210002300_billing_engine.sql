-- Migration 002300: Billing rates, monthly bill generation, advance bills, deposit reclassification & cron (docs/04, 06 §2, 07 §2.2 & §4, T1.15)

create or replace function public.set_billing_rate(
  p_amount bigint,
  p_effective_from date,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_cur_month date := date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date;
  v_rate_id uuid;
begin
  if v_estate_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 or p_effective_from is null or extract(day from p_effective_from) <> 1 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if p_effective_from < v_cur_month then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  insert into public.billing_rates (estate_id, bill_type, amount, effective_from, note, created_by)
  values (v_estate_id, 'ipl', p_amount, p_effective_from, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  on conflict (estate_id, bill_type, effective_from) do update
    set amount = excluded.amount,
        note = excluded.note,
        created_by = auth.uid()
  returning id into v_rate_id;

  return v_rate_id;
end;
$$;
revoke execute on function public.set_billing_rate(bigint, date, text) from public, anon;
grant execute on function public.set_billing_rate(bigint, date, text) to authenticated;

create or replace function private.get_unit_bill_recipients(p_unit_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct uid), '{}'::uuid[])
  from (
    select r.user_id as uid
    from public.residents r
    join public.households h on h.id = r.household_id
    where r.unit_id = p_unit_id
      and r.is_active = true
      and h.status = 'verified'
      and r.user_id is not null
    union
    select uo.user_id as uid
    from public.unit_owners uo
    where uo.unit_id = p_unit_id
      and uo.user_id is not null
      and uo.until is null
  ) sub;
$$;
revoke execute on function private.get_unit_bill_recipients(uuid) from public, anon, authenticated;

create or replace function private.issue_receipt_for_payment(
  p_payment_id uuid,
  p_issued_by uuid default auth.uid()
)
returns public.receipts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_estate public.estates;
  v_unit public.units;
  v_payer_name text;
  v_verifier_name text;
  v_items jsonb;
  v_now_jkt timestamp := now() at time zone 'Asia/Jakarta';
  v_seq bigint;
  v_number text;
  v_code text;
  v_receipt public.receipts;
begin
  select * into v_pay from public.payments where id = p_payment_id;
  if v_pay.id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select * into v_estate from public.estates where id = v_pay.estate_id;
  select * into v_unit from public.units where id = v_pay.unit_id;

  if v_pay.submitted_by is not null then
    select full_name into v_payer_name from public.profiles where id = v_pay.submitted_by;
  end if;
  if v_payer_name is null then
    select r.full_name into v_payer_name
    from public.residents r
    join public.households h on h.id = r.household_id
    where r.unit_id = v_pay.unit_id
      and h.status = 'verified'
      and r.relationship = 'head'
      and r.is_active = true
    limit 1;
  end if;
  if v_payer_name is null then
    v_payer_name := 'Penanggung Rumah ' || v_unit.label;
  end if;

  if p_issued_by is not null then
    select full_name into v_verifier_name from public.profiles where id = p_issued_by;
  else
    v_verifier_name := 'Sistem Otomatis';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'bill_id', b.id,
        'bill_type', b.bill_type,
        'period', b.period,
        'label', coalesce(b.description, case
          when b.bill_type = 'ipl' and b.period is not null then 'IPL ' || to_char(b.period, 'YYYY-MM')
          else upper(b.bill_type::text)
        end),
        'amount', pa.amount
      ) order by b.period asc nulls last, b.created_at asc
    ),
    '[]'::jsonb
  ) into v_items
  from public.payment_allocations pa
  join public.bills b on b.id = pa.bill_id
  where pa.payment_id = v_pay.id;

  v_seq := private.next_number(v_pay.estate_id, 'receipt:' || to_char(v_now_jkt, 'YYYY'));
  v_number := v_estate.short_code || '/IPL/' || to_char(v_now_jkt, 'YYYY/MM') || '/' || lpad(v_seq::text, 5, '0');

  loop
    v_code := private.random_base32(10);
    exit when not exists (select 1 from public.receipts where public_code = v_code);
  end loop;

  insert into public.receipts (
    estate_id, payment_id, unit_id, number, public_code, issued_at, issued_by, snapshot
  ) values (
    v_pay.estate_id,
    v_pay.id,
    v_pay.unit_id,
    v_number,
    v_code,
    now(),
    p_issued_by,
    jsonb_build_object(
      'estate', v_estate.name,
      'unit_label', v_unit.label,
      'payer_name', v_payer_name,
      'verifier_name', coalesce(v_verifier_name, 'Bendahara'),
      'method', v_pay.method,
      'total', v_pay.amount,
      'items', v_items
    )
  )
  returning * into v_receipt;

  return v_receipt;
end;
$$;
revoke execute on function private.issue_receipt_for_payment(uuid, uuid) from public, anon, authenticated;

create or replace function public.apply_unit_credits(p_unit_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_caller_estate uuid;
  v_unit record;
  v_credit bigint;
  v_bill public.bills;
  v_default_acc uuid;
  v_cat_dep_out uuid;
  v_cat_in uuid;
  v_pay_id uuid;
  v_paid_count integer := 0;
  v_trx_date date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if v_caller is not null then
    v_caller_estate := private.estate_id();
    if v_caller_estate is null then
      raise exception 'common.forbidden' using errcode = '42501';
    end if;
    if not private.aal2() then
      raise exception 'auth.mfa_required' using errcode = '42501';
    end if;
    if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
      raise exception 'finance.insufficient_permission' using errcode = '42501';
    end if;
  end if;

  for v_unit in
    select u.id, u.estate_id, u.rt_id
    from public.units u
    where (p_unit_id is null or u.id = p_unit_id)
      and (v_caller is null or u.estate_id = v_caller_estate)
      and exists (
        select 1 from public.unit_credits uc
        where uc.unit_id = u.id
      )
    order by u.estate_id, u.id
  loop
    perform 1 from public.units where id = v_unit.id for update;

    select coalesce(sum(amount), 0)::bigint into v_credit
    from public.unit_credits
    where unit_id = v_unit.id;

    if v_credit <= 0 then
      continue;
    end if;

    select coalesce(
      es.default_payment_cash_account_id,
      (select id from public.cash_accounts where estate_id = v_unit.estate_id and is_active = true order by is_payment_destination desc, created_at asc limit 1)
    ) into v_default_acc
    from public.estate_settings es
    where es.estate_id = v_unit.estate_id;

    if v_default_acc is null then
      continue;
    end if;

    select id into v_cat_dep_out
    from public.cash_categories
    where estate_id = v_unit.estate_id and code = 'unit_deposit_out';

    for v_bill in
      select *
      from public.bills
      where unit_id = v_unit.id
        and status = 'unpaid'
        and amount > 0
      order by coalesce(period, due_date) asc, created_at asc
      for update
    loop
      exit when v_credit < v_bill.amount;

      select id into v_cat_in
      from public.cash_categories
      where estate_id = v_unit.estate_id
        and code = case v_bill.bill_type
          when 'ipl' then 'ipl'
          when 'levy' then 'levy'
          when 'asset_rental' then 'asset_rental'
        end;

      insert into public.payments (
        estate_id, unit_id, rt_id, submitted_by, method, amount,
        cash_account_id, status, reviewed_by, reviewed_at, note
      ) values (
        v_unit.estate_id, v_unit.id, v_unit.rt_id, null, 'credit', v_bill.amount,
        v_default_acc, 'approved', v_caller, now(), 'Pemakaian saldo deposit rumah otomatis'
      ) returning id into v_pay_id;

      insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
      values (v_unit.estate_id, v_pay_id, v_bill.id, v_bill.amount);

      update public.bills
      set status = 'paid',
          paid_at = now(),
          updated_at = now()
      where id = v_bill.id;

      insert into public.unit_credits (
        estate_id, unit_id, amount, applied_payment_id, note, created_by
      ) values (
        v_unit.estate_id, v_unit.id, -v_bill.amount, v_pay_id,
        'Pemakaian deposit untuk ' || coalesce(to_char(v_bill.period, 'YYYY-MM'), v_bill.bill_type::text),
        v_caller
      );

      perform private.issue_receipt_for_payment(v_pay_id, v_caller);

      if v_cat_dep_out is not null and v_cat_in is not null then
        insert into public.cash_transactions (
          estate_id, cash_account_id, category_id, direction, amount, trx_date,
          description, payment_id, status, is_reclassification, created_by
        ) values
          (
            v_unit.estate_id, v_default_acc, v_cat_dep_out, 'out', v_bill.amount, v_trx_date,
            'Reklasifikasi pemakaian deposit tagihan rumah', v_pay_id, 'posted', true, v_caller
          ),
          (
            v_unit.estate_id, v_default_acc, v_cat_in, 'in', v_bill.amount, v_trx_date,
            'Pelunasan IPL dari saldo deposit rumah', v_pay_id, 'posted', true, v_caller
          );
      end if;

      v_credit := v_credit - v_bill.amount;
      v_paid_count := v_paid_count + 1;
    end loop;
  end loop;

  return v_paid_count;
end;
$$;
revoke execute on function public.apply_unit_credits(uuid) from public, anon;
grant execute on function public.apply_unit_credits(uuid) to authenticated;

create or replace function public.generate_monthly_bills(
  p_estate_id uuid,
  p_period date
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := auth.uid();
  v_rate bigint;
  v_due_day smallint;
  v_due_date date;
  v_inserted_ids uuid[];
  v_bill record;
  v_inserted_count integer := 0;
  v_uids uuid[];
begin
  if v_caller is not null then
    if p_estate_id is distinct from private.estate_id() then
      raise exception 'common.forbidden' using errcode = '42501';
    end if;
    if not private.aal2() then
      raise exception 'auth.mfa_required' using errcode = '42501';
    end if;
    if not (private.has_role_fresh('super_admin') or private.has_role_fresh('bendahara')) then
      raise exception 'finance.insufficient_permission' using errcode = '42501';
    end if;
  end if;

  if p_period is null or extract(day from p_period) <> 1 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select br.amount into v_rate
  from public.billing_rates br
  where br.estate_id = p_estate_id
    and br.bill_type = 'ipl'
    and br.effective_from <= p_period
  order by br.effective_from desc
  limit 1;

  if v_rate is null then
    return 0;
  end if;

  select ipl_due_day into v_due_day
  from public.estate_settings
  where estate_id = p_estate_id;
  v_due_date := (p_period + (coalesce(v_due_day, 10) - 1) * interval '1 day')::date;

  with inserted as (
    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status
    )
    select u.estate_id, u.id, u.rt_id, u.block_id, 'ipl', p_period,
           'IPL ' || to_char(p_period, 'MM/YYYY'), v_rate, v_due_date, 'unpaid'
    from public.units u
    where u.estate_id = p_estate_id
      and u.is_billable = true
      and not exists (
        select 1 from public.bills b
        where b.unit_id = u.id
          and b.bill_type = 'ipl'
          and b.period = p_period
          and b.status <> 'cancelled'
      )
    returning id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_inserted_ids from inserted;

  v_inserted_count := coalesce(array_length(v_inserted_ids, 1), 0);
  if v_inserted_count = 0 then
    return 0;
  end if;

  for v_bill in
    select id, unit_id, amount
    from public.bills
    where id = any(v_inserted_ids)
  loop
    perform public.apply_unit_credits(v_bill.unit_id);

    if exists (select 1 from public.bills where id = v_bill.id and status = 'unpaid') then
      v_uids := private.get_unit_bill_recipients(v_bill.unit_id);
      perform private.notify_users(
        p_estate_id,
        v_uids,
        'billing',
        'Tagihan IPL ' || to_char(p_period, 'MM/YYYY') || ' terbit',
        'Tagihan sebesar Rp ' || trim(to_char(v_bill.amount, '999G999G999')) || ' telah diterbitkan.',
        '/tagihan',
        jsonb_build_object('bill_id', v_bill.id, 'period', p_period),
        'normal',
        true
      );
    end if;
  end loop;

  return v_inserted_count;
end;
$$;
revoke execute on function public.generate_monthly_bills(uuid, date) from public, anon;
grant execute on function public.generate_monthly_bills(uuid, date) to authenticated;

create or replace function public.create_advance_bills(
  p_unit_id uuid,
  p_months integer
)
returns setof public.bills
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_unit public.units;
  v_cur_month date := date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date;
  v_rate bigint;
  v_due_day smallint;
  v_start_month date;
  v_target_period date;
  v_due_date date;
  v_created_ids uuid[] := '{}'::uuid[];
  v_new_id uuid;
  i integer;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if p_months is null or p_months < 1 or p_months > 12 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_unit from public.units where id = p_unit_id;
  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (
    p_unit_id = any(private.my_unit_ids())
    or private.has_role_fresh('bendahara')
    or private.has_role_fresh('super_admin')
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select br.amount into v_rate
  from public.billing_rates br
  where br.estate_id = v_estate_id
    and br.bill_type = 'ipl'
    and br.effective_from <= v_cur_month
  order by br.effective_from desc
  limit 1;

  if v_rate is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select ipl_due_day into v_due_day from public.estate_settings where estate_id = v_estate_id;

  select coalesce(max(b.period), (v_cur_month - interval '1 month')::date) into v_start_month
  from public.bills b
  where b.unit_id = p_unit_id
    and b.bill_type = 'ipl'
    and b.status <> 'cancelled';

  v_start_month := greatest((v_start_month + interval '1 month')::date, v_cur_month);

  for i in 0..(p_months - 1) loop
    v_target_period := (v_start_month + make_interval(months => i))::date;
    v_due_date := (v_target_period + (coalesce(v_due_day, 10) - 1) * interval '1 day')::date;

    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status
    ) values (
      v_estate_id, v_unit.id, v_unit.rt_id, v_unit.block_id, 'ipl', v_target_period,
      'IPL ' || to_char(v_target_period, 'MM/YYYY') || ' (Bayar di Muka)',
      v_rate, v_due_date, 'unpaid'
    )
    returning id into v_new_id;

    v_created_ids := array_append(v_created_ids, v_new_id);
  end loop;

  return query
    select * from public.bills
    where id = any(v_created_ids)
    order by period asc;
end;
$$;
revoke execute on function public.create_advance_bills(uuid, integer) from public, anon;
grant execute on function public.create_advance_bills(uuid, integer) to authenticated;

-- Cron job: run daily 17:05 UTC (00:05 WIB next day) and generate when local estate day = 1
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
begin
  insert into public.job_runs (job_name, status)
  values ('generate_monthly_bills', 'running')
  returning id into v_run_id;

  for v_est in select id, timezone from public.estates loop
    v_local_today := (now() at time zone v_est.timezone)::date;
    if extract(day from v_local_today) = 1 then
      v_total := v_total + public.generate_monthly_bills(v_est.id, date_trunc('month', v_local_today)::date);
    end if;
  end loop;

  update public.job_runs
  set finished_at = now(),
      status = 'success',
      rows_affected = v_total
  where id = v_run_id;

  return v_total;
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
revoke execute on function private.cron_generate_monthly_bills() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule(
      'generate_monthly_bills',
      '5 17 * * *',
      'select private.cron_generate_monthly_bills();'
    );
  end if;
end $$;
