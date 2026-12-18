-- Migration 20270114030100: reports, compliance and reminders know about part-paid bills (D60, T1.35).
-- A bill being paid in installments keeps status 'unpaid' with paid_amount > 0. Everything that counted a bill's
-- full amount as owed now counts what is still owed (amount - paid_amount); the collected figures count paid_amount.
-- Copies the latest definitions: v_unit_ipl_status (20261210003500), get_compliance_dashboard (20261213030200),
-- get_arrears (20261210003500), get_bill_summary (20261222010100), private.run_billing_reminders_for_estate
-- (20261216010300), get_component_report (20261220010400).

-- 1. Compliance view: collected_amount is what was actually paid (including parts of unsettled bills); two columns
-- are added at the end for units that are part way through paying.
create or replace view public.v_unit_ipl_status with (security_invoker = true) as
select b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period,
       sum(b.amount)::bigint as amount,
       case when bool_and(b.status in ('paid','waived')) then 'paid'
            when bool_or(b.status = 'pending_verification') then 'pending'
            else 'unpaid' end as status,
       coalesce(sum(b.paid_amount), 0)::bigint as collected_amount,
       coalesce(sum(b.paid_amount) filter (where b.status <> 'paid'), 0)::bigint as installment_paid_amount,
       coalesce(bool_or(b.paid_amount > 0 and b.status <> 'paid'), false) as has_installment
from public.bills b
join public.units u on u.id = b.unit_id and u.estate_id = b.estate_id and u.is_billable
where b.bill_type = 'ipl' and b.status <> 'cancelled'
group by b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period;

-- 2. Compliance dashboard: arrears are what is still owed; the KPI counts houses paying in installments.
CREATE OR REPLACE FUNCTION public.get_compliance_dashboard(p_period date, p_rt_id uuid DEFAULT NULL::uuid, p_block_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_estate_id uuid := private.estate_id();
  v_is_fin boolean := private.has_any_role(array['bendahara','ketua_rw','super_admin']);
  v_rt_scopes uuid[] := private.rt_scopes();
  v_period date := date_trunc('month', coalesce(p_period, (now() at time zone 'Asia/Jakarta')::date))::date;
  v_start_12m date := (v_period - interval '11 months')::date;
  v_start_6m date := (v_period - interval '5 months')::date;
  v_kpi jsonb;
  v_trend jsonb;
  v_heatmap jsonb;
  v_per_rt jsonb;
  v_per_block jsonb;
  v_pending_payments integer;
  v_arrears_amount bigint;
  v_three_month_arrears integer;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not (v_is_fin or private.has_role('ketua_rt')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if not v_is_fin and p_rt_id is not null and not (p_rt_id = any(v_rt_scopes)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'billable_units', coalesce(count(*), 0)::int,
    'paid_units', coalesce(count(*) filter (where status = 'paid'), 0)::int,
    'pending_units', coalesce(count(*) filter (where status = 'pending'), 0)::int,
    'unpaid_units', coalesce(count(*) filter (where status = 'unpaid'), 0)::int,
    'billed_amount', coalesce(sum(amount), 0)::bigint,
    'installment_units', coalesce(count(*) filter (where has_installment), 0)::int,
    'installment_paid_amount', coalesce(sum(installment_paid_amount), 0)::bigint,
    'collected_amount', coalesce(sum(collected_amount), 0)::bigint,
    'compliance_percent', coalesce(round(count(*) filter (where status = 'paid')::numeric * 100 / nullif(count(*), 0), 1), 0)
  ) into v_kpi
  from public.v_unit_ipl_status v
  where v.estate_id = v_estate_id
    and v.period = v_period
    and (p_rt_id is null or v.rt_id = p_rt_id)
    and (p_block_id is null or v.block_id = p_block_id)
    and (v_is_fin or v.rt_id = any(v_rt_scopes));

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.period), '[]'::jsonb)
  into v_trend
  from (
    select
      m::date as period,
      count(v.unit_id)::int as billable_units,
      count(v.unit_id) filter (where v.status = 'paid')::int as paid_units,
      coalesce(sum(v.collected_amount), 0)::bigint as collected_amount,
      coalesce(round(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / nullif(count(v.unit_id), 0), 1), 0) as compliance_percent
    from generate_series(v_start_12m, v_period, interval '1 month') as m
    left join public.v_unit_ipl_status v
      on v.estate_id = v_estate_id
     and v.period = m::date
     and v.period between v_start_12m and v_period
     and (p_rt_id is null or v.rt_id = p_rt_id)
     and (p_block_id is null or v.block_id = p_block_id)
     and (v_is_fin or v.rt_id = any(v_rt_scopes))
    group by m
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.sort_order, sub.block_code, sub.period), '[]'::jsonb)
  into v_heatmap
  from (
    select
      blk.id as block_id,
      blk.code as block_code,
      blk.sort_order,
      m::date as period,
      count(v.unit_id)::int as billable_units,
      count(v.unit_id) filter (where v.status = 'paid')::int as paid_units,
      case when count(v.unit_id) = 0 then null
           else round(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / count(v.unit_id), 0)
      end as compliance_percent
    from public.blocks blk
    cross join generate_series(v_start_6m, v_period, interval '1 month') as m
    left join public.v_unit_ipl_status v
      on v.estate_id = blk.estate_id and v.block_id = blk.id
     and v.period = m::date
     and v.period between v_start_6m and v_period
    where blk.estate_id = v_estate_id
      and (p_rt_id is null or blk.rt_id = p_rt_id)
      and (p_block_id is null or blk.id = p_block_id)
      and (v_is_fin or blk.rt_id = any(v_rt_scopes))
    group by blk.id, blk.code, blk.sort_order, m
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.rt_number), '[]'::jsonb)
  into v_per_rt
  from (
    select
      r.id as rt_id,
      r.number as rt_number,
      count(v.unit_id)::int as billable_units,
      count(v.unit_id) filter (where v.status = 'paid')::int as paid_units,
      count(v.unit_id) filter (where v.status = 'pending')::int as pending_units,
      count(v.unit_id) filter (where v.status = 'unpaid')::int as unpaid_units,
      coalesce(sum(v.amount), 0)::bigint as billed_amount,
      coalesce(sum(v.collected_amount), 0)::bigint as collected_amount,
      coalesce(round(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / nullif(count(v.unit_id), 0), 1), 0) as compliance_percent
    from public.rts r
    left join public.v_unit_ipl_status v
      on v.estate_id = r.estate_id and v.rt_id = r.id and v.period = v_period
      and (p_block_id is null or v.block_id = p_block_id)
    where r.estate_id = v_estate_id
      and (p_rt_id is null or r.id = p_rt_id)
      and (p_block_id is null or exists (
        select 1 from public.blocks b where b.id = p_block_id and b.rt_id = r.id and b.estate_id = r.estate_id
      ))
      and (v_is_fin or r.id = any(v_rt_scopes))
    group by r.id, r.number
  ) sub;

  select coalesce(jsonb_agg(row_to_json(sub) order by sub.sort_order, sub.block_code), '[]'::jsonb)
  into v_per_block
  from (
    select
      blk.id as block_id,
      blk.code as block_code,
      blk.sort_order,
      r.number as rt_number,
      count(v.unit_id)::int as billable_units,
      count(v.unit_id) filter (where v.status = 'paid')::int as paid_units,
      count(v.unit_id) filter (where v.status = 'pending')::int as pending_units,
      count(v.unit_id) filter (where v.status = 'unpaid')::int as unpaid_units,
      coalesce(sum(v.amount), 0)::bigint as billed_amount,
      coalesce(sum(v.collected_amount), 0)::bigint as collected_amount,
      coalesce(round(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / nullif(count(v.unit_id), 0), 1), 0) as compliance_percent
    from public.blocks blk
    join public.rts r on r.id = blk.rt_id and r.estate_id = blk.estate_id
    left join public.v_unit_ipl_status v on v.estate_id = blk.estate_id and v.block_id = blk.id and v.period = v_period
    where blk.estate_id = v_estate_id
      and (p_rt_id is null or blk.rt_id = p_rt_id)
      and (p_block_id is null or blk.id = p_block_id)
      and (v_is_fin or blk.rt_id = any(v_rt_scopes))
    group by blk.id, blk.code, blk.sort_order, r.number
  ) sub;

  select count(*)::integer into v_pending_payments
    from public.payments p
    join public.units u on u.id = p.unit_id and u.estate_id = p.estate_id
    where p.estate_id = v_estate_id and p.status = 'pending'
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (p_block_id is null or u.block_id = p_block_id)
      and (v_is_fin or u.rt_id = any(v_rt_scopes));

  select coalesce(sum(a.amount), 0)::bigint, count(*) filter (where a.months >= 3)::integer
    into v_arrears_amount, v_three_month_arrears
    from (
      select count(*) as months, sum(b.amount - b.paid_amount) as amount
      from public.bills b
      join public.units u on u.id = b.unit_id and u.estate_id = b.estate_id and u.is_billable
      where b.estate_id = v_estate_id and b.bill_type = 'ipl' and b.period <= v_period
        and b.status in ('unpaid', 'pending_verification')
        and (p_rt_id is null or u.rt_id = p_rt_id)
        and (p_block_id is null or u.block_id = p_block_id)
        and (v_is_fin or u.rt_id = any(v_rt_scopes))
      group by b.unit_id
    ) a;

  return jsonb_build_object(
    'period', v_period,
    'kpi', v_kpi || jsonb_build_object(
      'pending_payments', v_pending_payments,
      'arrears_amount', v_arrears_amount,
      'three_month_arrears', v_three_month_arrears
    ),
    'trend_12m', v_trend,
    'heatmap', v_heatmap,
    'per_rt', v_per_rt,
    'per_block', v_per_block
  );
end;
$function$;

revoke execute on function public.get_compliance_dashboard(date, uuid, uuid) from public, anon;
grant execute on function public.get_compliance_dashboard(date, uuid, uuid) to authenticated;

-- 3. Arrears list: total_arrears is what is still owed.
create or replace function public.get_arrears(
  p_min_months integer default 1,
  p_rt_id uuid default null,
  p_limit integer default 100,
  p_cursor text default null,
  p_block_id uuid default null,
  p_status public.bill_status default null,
  p_period date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_is_fin boolean := private.has_any_role(array['bendahara','ketua_rw','super_admin']);
  v_rt_scopes uuid[] := private.rt_scopes();
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 100);
  v_rows jsonb;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not (v_is_fin or private.has_role('ketua_rt')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if not v_is_fin and p_rt_id is not null and not (p_rt_id = any(v_rt_scopes)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  with arrears as (
    select
      u.id as unit_id,
      u.label as unit_label,
      r.number as rt_number,
      u.billing_party,
      coalesce(
        case when u.billing_party = 'owner' then (
          select uo.full_name from public.unit_owners uo
          where uo.estate_id = v_estate_id and uo.unit_id = u.id and uo.until is null
          order by uo.is_primary desc, uo.created_at asc limit 1
        ) else null end,
        (
          select res.full_name from public.residents res
          join public.households h on h.id = res.household_id
          where h.estate_id = v_estate_id and res.estate_id = v_estate_id and res.unit_id = u.id and h.status = 'verified' and res.relationship = 'head' and res.is_active = true
          order by h.verified_at desc nulls last limit 1
        ),
        'Pemilik / Penghuni'
      ) as responsible_name,
      count(b.id) filter (where b.status in ('unpaid', 'pending_verification') and (p_status is null or b.status = p_status))::int as months_unpaid,
      coalesce(sum(b.amount - b.paid_amount) filter (where b.status in ('unpaid', 'pending_verification') and (p_status is null or b.status = p_status)), 0)::bigint as total_arrears,
      max(b.period) filter (where b.status = 'paid') as last_paid_period
    from public.units u
    join public.rts r on r.id = u.rt_id and r.estate_id = u.estate_id
    left join public.bills b on b.estate_id = u.estate_id and b.unit_id = u.id and b.bill_type = 'ipl'
      and b.status <> 'cancelled' and (p_period is null or b.period <= p_period)
    where u.estate_id = v_estate_id
      and u.is_billable = true
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (v_is_fin or u.rt_id = any(v_rt_scopes))
      and (p_block_id is null or u.block_id = p_block_id)
    group by u.id, u.label, r.number, u.billing_party
    having count(b.id) filter (where b.status in ('unpaid', 'pending_verification') and (p_status is null or b.status = p_status)) >= greatest(coalesce(p_min_months, 1), 1)
  ), ranked as (
    select arrears.*, row_number() over (order by total_arrears desc, unit_label asc) as row_num
    from arrears
  )
  select coalesce(jsonb_agg(to_jsonb(sub) - 'row_num' order by row_num), '[]'::jsonb)
    into v_rows
    from (
      select * from ranked
      where row_num > coalesce((select row_num from ranked where unit_label = p_cursor), 0)
      order by row_num
      limit v_limit
    ) sub;

  return v_rows;
end;
$$;
revoke execute on function public.get_arrears(integer, uuid, integer, text, uuid, public.bill_status, date) from public, anon;
grant execute on function public.get_arrears(integer, uuid, integer, text, uuid, public.bill_status, date) to authenticated;

-- 4. Bill summary: unpaid_amount is what is still owed.
create or replace function public.get_bill_summary(
  p_period date default null,
  p_status text default null
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'total', count(*),
    'paid', count(*) filter (where b.status = 'paid'),
    'unpaid_amount', coalesce(sum(b.amount - b.paid_amount) filter (where b.status = 'unpaid'), 0)::bigint,
    'pending', count(*) filter (where b.status in ('pending_verification', 'waiver_pending'))
  )
  from public.bills b
  where (p_period is null or b.period = p_period)
    and (p_status is null or b.status::text = p_status);
$$;
revoke execute on function public.get_bill_summary(date, text) from public, anon;
grant execute on function public.get_bill_summary(date, text) to authenticated;

-- 5. Reminders name what is still owed ('dengan sisa Rp …' when the bill is part paid).
create or replace function private.run_billing_reminders_for_estate(p_estate_id uuid, p_today date)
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
      b.amount - b.paid_amount as amount,
      b.paid_amount,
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
        format('Tagihan %s (%s) %s Rp %s jatuh tempo pada %s.', v_bill.title, v_bill.unit_label, case when v_bill.paid_amount > 0 then 'dengan sisa' else 'sebesar' end, v_amount_text, v_due_text),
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
      b.amount - b.paid_amount as amount,
      b.paid_amount,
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
        format('Tagihan %s (%s) %s Rp %s jatuh tempo hari ini.', v_bill.title, v_bill.unit_label, case when v_bill.paid_amount > 0 then 'dengan sisa' else 'sebesar' end, v_amount_text),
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
        sum(b.amount - b.paid_amount)::bigint as total_amount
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

-- 6. Component report: a bill being paid in installments stays 'outstanding' in full until it is settled;
-- installment_collected shows how much of it has been received so far, split per component.
create or replace function public.get_component_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_from date;
  v_to date;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (
    private.has_role_fresh('bendahara')
    or private.has_role_fresh('super_admin')
    or private.has_role_fresh('ketua_rw')
  ) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_from is null or p_to is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  v_from := date_trunc('month', p_from)::date;
  v_to := date_trunc('month', p_to)::date;
  if v_to < v_from
     or (extract(year from v_to) - extract(year from v_from)) * 12
        + extract(month from v_to) - extract(month from v_from) + 1 > 24 then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'period', g.period,
        'component_id', g.component_id,
        'component_name', g.name,
        'billed', g.billed,
        'paid', g.paid,
        'outstanding', g.outstanding,
        'waived', g.waived,
        'installment_collected', g.installment_collected
      )
      order by g.period, g.sort_order nulls last, g.name
    )
    from (
      select s.period,
             s.component_id,
             coalesce(max(bc.name), max(s.name)) as name,
             min(bc.sort_order) as sort_order,
             sum(s.amount)::bigint as billed,
             coalesce(sum(s.amount) filter (where s.status = 'paid'), 0)::bigint as paid,
             coalesce(sum(s.amount) filter (where s.status in ('unpaid', 'pending_verification', 'waiver_pending')), 0)::bigint as outstanding,
             coalesce(sum(s.amount) filter (where s.status = 'waived'), 0)::bigint as waived,
             coalesce(sum(s.share) filter (where s.status in ('unpaid', 'pending_verification', 'waiver_pending')), 0)::bigint as installment_collected
      from (
        select b.period, i.component_id, i.name, b.status, i.amount,
               -- Part of an unsettled bill already paid, split over its components in proportion; the
               -- rounding difference goes to the largest component so the shares add up to paid_amount.
               case when b.amount = 0 then 0 else floor(i.amount::numeric * b.paid_amount / b.amount)::bigint end
               + case when row_number() over (partition by b.id order by i.amount desc, i.id) = 1
                      then b.paid_amount - sum(case when b.amount = 0 then 0
                                                    else floor(i.amount::numeric * b.paid_amount / b.amount)::bigint end)
                                           over (partition by b.id)
                      else 0 end as share
        from public.bill_items i
        join public.bills b on b.id = i.bill_id
        where b.estate_id = v_estate_id
          and b.bill_type = 'ipl'
          and b.status <> 'cancelled'
          and b.period between v_from and v_to
        union all
        select b.period, null::uuid, null::text, b.status, b.amount, b.paid_amount
        from public.bills b
        where b.estate_id = v_estate_id
          and b.bill_type = 'ipl'
          and b.status <> 'cancelled'
          and b.period between v_from and v_to
          and not exists (select 1 from public.bill_items i where i.bill_id = b.id)
      ) s
      left join public.billing_components bc on bc.id = s.component_id
      group by s.period, s.component_id
    ) g
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.get_component_report(date, date) from public, anon;
grant execute on function public.get_component_report(date, date) to authenticated;

-- 7. Houses paying in installments: one row per part-paid (or planned) IPL bill, for the treasurer, the RW head
-- and the super admin (a Ketua RT sees their own RT). Paged by row, like get_arrears.
create or replace function public.list_installment_overview(
  p_period date default null,
  p_rt_id uuid default null,
  p_limit integer default 50,
  p_cursor uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_is_fin boolean := private.has_any_role(array['bendahara','ketua_rw','super_admin']);
  v_rt_scopes uuid[] := private.rt_scopes();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_period date := case when p_period is null then null else date_trunc('month', p_period)::date end;
  v_rows jsonb;
  v_total_remaining bigint;
  v_total_bills integer;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not (v_is_fin or private.has_role('ketua_rt')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if not v_is_fin and p_rt_id is not null and not (p_rt_id = any(v_rt_scopes)) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  with scoped as (
    select
      b.id as bill_id,
      b.unit_id,
      u.label as unit_label,
      r.number as rt_number,
      b.period,
      b.amount,
      b.paid_amount,
      (b.amount - b.paid_amount) as remaining,
      b.status,
      (select count(*)::int
         from public.payment_allocations pa
         join public.payments p on p.id = pa.payment_id and p.status = 'approved'
        where pa.bill_id = b.id) as installments_paid,
      pl.mode as plan_mode,
      pl.installment_count as plan_count
    from public.bills b
    join public.units u on u.id = b.unit_id and u.estate_id = b.estate_id
    join public.rts r on r.id = u.rt_id and r.estate_id = u.estate_id
    left join public.bill_installment_plans pl on pl.bill_id = b.id and pl.status = 'active'
    where b.estate_id = v_estate_id
      and b.bill_type = 'ipl'
      and b.status in ('unpaid', 'pending_verification')
      and (b.paid_amount > 0 or pl.id is not null)
      and (v_period is null or b.period = v_period)
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (v_is_fin or u.rt_id = any(v_rt_scopes))
  ), ranked as (
    select s.*, row_number() over (order by s.period desc nulls last, s.unit_label asc, s.bill_id asc) as row_num
    from scoped s
  )
  select
    coalesce(sum(remaining), 0)::bigint,
    count(*)::int
  into v_total_remaining, v_total_bills
  from ranked;

  with scoped as (
    select
      b.id as bill_id,
      b.unit_id,
      u.label as unit_label,
      r.number as rt_number,
      b.period,
      b.amount,
      b.paid_amount,
      (b.amount - b.paid_amount) as remaining,
      b.status,
      (select count(*)::int
         from public.payment_allocations pa
         join public.payments p on p.id = pa.payment_id and p.status = 'approved'
        where pa.bill_id = b.id) as installments_paid,
      pl.mode as plan_mode,
      pl.installment_count as plan_count
    from public.bills b
    join public.units u on u.id = b.unit_id and u.estate_id = b.estate_id
    join public.rts r on r.id = u.rt_id and r.estate_id = u.estate_id
    left join public.bill_installment_plans pl on pl.bill_id = b.id and pl.status = 'active'
    where b.estate_id = v_estate_id
      and b.bill_type = 'ipl'
      and b.status in ('unpaid', 'pending_verification')
      and (b.paid_amount > 0 or pl.id is not null)
      and (v_period is null or b.period = v_period)
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (v_is_fin or u.rt_id = any(v_rt_scopes))
  ), ranked as (
    select s.*, row_number() over (order by s.period desc nulls last, s.unit_label asc, s.bill_id asc) as row_num
    from scoped s
  )
  select coalesce(jsonb_agg(
           (to_jsonb(sub) - 'row_num') || jsonb_build_object(
             'parts_left', case when sub.plan_mode = 'fixed' then greatest(sub.plan_count - sub.installments_paid, 0) else null end)
           order by sub.row_num), '[]'::jsonb)
    into v_rows
    from (
      select * from ranked
      where row_num > coalesce((select row_num from ranked where bill_id = p_cursor), 0)
      order by row_num
      limit v_limit
    ) sub;

  return jsonb_build_object(
    'rows', v_rows,
    'total_remaining', v_total_remaining,
    'total_bills', v_total_bills
  );
end;
$$;
revoke execute on function public.list_installment_overview(date, uuid, integer, uuid) from public, anon;
grant execute on function public.list_installment_overview(date, uuid, integer, uuid) to authenticated;
