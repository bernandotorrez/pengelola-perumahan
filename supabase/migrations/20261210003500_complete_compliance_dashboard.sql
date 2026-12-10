create or replace view public.v_unit_ipl_status with (security_invoker = true) as
select b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period,
       sum(b.amount)::bigint as amount,
       case when bool_and(b.status in ('paid','waived')) then 'paid'
            when bool_or(b.status = 'pending_verification') then 'pending'
            else 'unpaid' end as status,
       coalesce(sum(b.amount) filter (where b.status = 'paid'), 0)::bigint as collected_amount
from public.bills b
join public.units u on u.id = b.unit_id and u.estate_id = b.estate_id and u.is_billable
where b.bill_type = 'ipl' and b.status <> 'cancelled'
group by b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period;

create or replace function public.get_compliance_dashboard(
  p_period date,
  p_rt_id uuid default null,
  p_block_id uuid default null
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
$$;
revoke execute on function public.get_compliance_dashboard(date, uuid, uuid) from public, anon;
grant execute on function public.get_compliance_dashboard(date, uuid, uuid) to authenticated;

drop function public.get_arrears(integer, uuid, integer, text);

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
      coalesce(sum(b.amount) filter (where b.status in ('unpaid', 'pending_verification') and (p_status is null or b.status = p_status)), 0)::bigint as total_arrears,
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
