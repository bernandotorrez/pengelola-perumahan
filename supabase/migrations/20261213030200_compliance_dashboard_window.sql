-- Migration 20261213030200: bound the compliance dashboard trend and heatmap to their window (T4.10)
-- The 12-month trend and 6-month heatmap joined v_unit_ipl_status on `period = m`, which the planner
-- cannot push into the view, so every call aggregated the whole bill history (~30,000 rows after 5 years).
-- Adding an explicit period range lets the bills_estate_period_status_idx range scan do the work.
-- Measured on 5 years of synthetic data: p50 45 ms -> 15 ms (docs/runbooks/uji-beban.md).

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
      select count(*) as months, sum(b.amount) as amount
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
