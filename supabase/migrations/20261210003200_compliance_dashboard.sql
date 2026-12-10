-- Migration 003200: Compliance dashboard, arrears list, and 3-day rate-limited payment reminders (docs/07 §2.2, T1.24)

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
    'collected_amount', coalesce(sum(amount) filter (where status = 'paid'), 0)::bigint,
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
      on v.block_id = blk.id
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
      coalesce(sum(v.amount), 0)::bigint as billed_amount,
      coalesce(sum(v.amount) filter (where v.status = 'paid'), 0)::bigint as collected_amount,
      coalesce(round(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / nullif(count(v.unit_id), 0), 1), 0) as compliance_percent
    from public.rts r
    left join public.v_unit_ipl_status v on v.rt_id = r.id and v.period = v_period
    where r.estate_id = v_estate_id
      and (p_rt_id is null or r.id = p_rt_id)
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
      coalesce(sum(v.amount), 0)::bigint as billed_amount,
      coalesce(sum(v.amount) filter (where v.status = 'paid'), 0)::bigint as collected_amount,
      coalesce(round(count(v.unit_id) filter (where v.status = 'paid')::numeric * 100 / nullif(count(v.unit_id), 0), 1), 0) as compliance_percent
    from public.blocks blk
    join public.rts r on r.id = blk.rt_id
    left join public.v_unit_ipl_status v on v.block_id = blk.id and v.period = v_period
    where blk.estate_id = v_estate_id
      and (p_rt_id is null or blk.rt_id = p_rt_id)
      and (p_block_id is null or blk.id = p_block_id)
      and (v_is_fin or blk.rt_id = any(v_rt_scopes))
    group by blk.id, blk.code, blk.sort_order, r.number
  ) sub;

  return jsonb_build_object(
    'period', v_period,
    'kpi', v_kpi,
    'trend_12m', v_trend,
    'heatmap', v_heatmap,
    'per_rt', v_per_rt,
    'per_block', v_per_block
  );
end;
$$;
revoke execute on function public.get_compliance_dashboard(date, uuid, uuid) from public, anon;
grant execute on function public.get_compliance_dashboard(date, uuid, uuid) to authenticated;

create or replace function public.get_arrears(
  p_min_months integer default 1,
  p_rt_id uuid default null,
  p_limit integer default 100,
  p_cursor text default null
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
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 500);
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

  select coalesce(jsonb_agg(row_to_json(sub)), '[]'::jsonb)
  into v_rows
  from (
    select
      u.id as unit_id,
      u.label as unit_label,
      r.number as rt_number,
      u.billing_party,
      coalesce(
        case when u.billing_party = 'owner' then (
          select uo.full_name from public.unit_owners uo
          where uo.unit_id = u.id and uo.until is null
          order by uo.is_primary desc, uo.created_at asc limit 1
        ) else null end,
        (
          select res.full_name from public.residents res
          join public.households h on h.id = res.household_id
          where res.unit_id = u.id and h.status = 'verified' and res.relationship = 'head' and res.is_active = true
          order by h.verified_at desc nulls last limit 1
        ),
        'Pemilik / Penghuni'
      ) as responsible_name,
      count(b.id) filter (where b.status in ('unpaid', 'pending_verification'))::int as months_unpaid,
      coalesce(sum(b.amount) filter (where b.status in ('unpaid', 'pending_verification')), 0)::bigint as total_arrears,
      max(b.period) filter (where b.status = 'paid') as last_paid_period
    from public.units u
    join public.rts r on r.id = u.rt_id
    left join public.bills b on b.unit_id = u.id and b.bill_type = 'ipl' and b.status <> 'cancelled'
    where u.estate_id = v_estate_id
      and u.is_billable = true
      and (p_rt_id is null or u.rt_id = p_rt_id)
      and (v_is_fin or u.rt_id = any(v_rt_scopes))
      and (p_cursor is null or u.label > p_cursor)
    group by u.id, u.label, r.number, u.billing_party
    having count(b.id) filter (where b.status in ('unpaid', 'pending_verification')) >= greatest(coalesce(p_min_months, 1), 1)
    order by total_arrears desc, u.label asc
    limit v_limit
  ) sub;

  return v_rows;
end;
$$;
revoke execute on function public.get_arrears(integer, uuid, integer, text) from public, anon;
grant execute on function public.get_arrears(integer, uuid, integer, text) to authenticated;

create or replace function public.send_payment_reminders(p_unit_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_is_fin boolean := private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin');
  v_is_rt boolean := private.has_role_fresh('ketua_rt');
  v_rt_scopes uuid[];
  v_unit record;
  v_recipients uuid[];
  v_unpaid_total bigint;
  v_sent_count integer := 0;
  v_bucket_kind text := 'manual_reminder:' || floor(extract(epoch from now()) / 259200)::bigint::text;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not (v_is_fin or v_is_rt) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_unit_ids is null or cardinality(p_unit_ids) = 0 then
    return 0;
  end if;

  select coalesce(array_agg(rt_id), '{}'::uuid[]) into v_rt_scopes
  from public.user_roles
  where user_id = v_uid and estate_id = v_estate_id and role = 'ketua_rt' and revoked_at is null;

  if not v_is_fin and exists (
    select 1 from public.units u
    where u.id = any(p_unit_ids)
      and (u.estate_id <> v_estate_id or not (u.rt_id = any(v_rt_scopes)))
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  for v_unit in
    select u.id, u.label
    from public.units u
    where u.id = any(p_unit_ids)
      and u.estate_id = v_estate_id
  loop
    -- Respect max 1 reminder per unit per 3 days
    if exists (
      select 1 from private.sent_reminders sr
      where sr.entity_id = v_unit.id
        and sr.kind like 'manual_reminder:%'
        and sr.sent_at > now() - interval '3 days'
    ) then
      continue;
    end if;

    select coalesce(sum(b.amount), 0)::bigint into v_unpaid_total
    from public.bills b
    where b.unit_id = v_unit.id
      and b.status = 'unpaid';

    if v_unpaid_total <= 0 then
      continue;
    end if;

    v_recipients := private.get_unit_bill_recipients(v_unit.id);
    if array_length(v_recipients, 1) is null then
      continue;
    end if;

    perform private.notify_users(
      v_estate_id,
      v_recipients,
      'billing',
      'Pengingat tagihan IPL — ' || v_unit.label,
      'Terdapat tagihan IPL sebesar Rp ' || trim(to_char(v_unpaid_total, '999G999G999')) || ' yang belum dilunasi.',
      '/tagihan',
      jsonb_build_object('unit_id', v_unit.id, 'total', v_unpaid_total),
      'normal',
      true
    );

    insert into private.sent_reminders (entity_id, user_id, kind, sent_at)
    values (v_unit.id, v_recipients[1], v_bucket_kind, now())
    on conflict (entity_id, user_id, kind) do nothing;

    v_sent_count := v_sent_count + 1;
  end loop;

  return v_sent_count;
end;
$$;
revoke execute on function public.send_payment_reminders(uuid[]) from public, anon;
grant execute on function public.send_payment_reminders(uuid[]) to authenticated;
