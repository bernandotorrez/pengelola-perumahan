-- Migration 20261220010300: bill generation from components with per-unit exemptions
-- (docs/superpowers/specs/2026-12-16-komponen-tarif-ipl-design.md §5)

-- Components that apply to one unit for one period: active components with a rate effective
-- at p_rate_month (default: the period itself; else the period's own rate), minus active exemptions covering the period.
create or replace function private.unit_bill_components(
  p_estate_id uuid,
  p_unit_id uuid,
  p_period date,
  p_rate_month date default null
)
returns table (component_id uuid, name text, amount bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, r.amount
  from public.billing_components c
  cross join lateral (
    -- The rate in force at p_rate_month (default: the period). A component with no rate yet
    -- at p_rate_month falls back to the rate in force at the period itself, so advance bills
    -- still carry components whose first rate starts before the billed month.
    select coalesce(
      (select br.amount from public.billing_rates br
       where br.estate_id = c.estate_id and br.component_id = c.id
         and br.effective_from <= coalesce(p_rate_month, p_period)
       order by br.effective_from desc limit 1),
      (select br.amount from public.billing_rates br
       where br.estate_id = c.estate_id and br.component_id = c.id
         and br.effective_from <= p_period
       order by br.effective_from desc limit 1)
    ) as amount
  ) r
  where c.estate_id = p_estate_id
    and c.is_active
    and r.amount is not null
    and not exists (
      select 1 from public.unit_component_exemptions e
      where e.unit_id = p_unit_id
        and e.component_id = c.id
        and e.revoked_at is null
        and e.valid_from <= p_period
        and (e.valid_until is null or p_period <= e.valid_until)
    )
  order by c.sort_order, c.created_at;
$$;
revoke execute on function private.unit_bill_components(uuid, uuid, date, date) from public, anon, authenticated;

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

  select ipl_due_day into v_due_day
  from public.estate_settings
  where estate_id = p_estate_id;
  v_due_date := (p_period + (coalesce(v_due_day, 10) - 1) * interval '1 day')::date;

  -- One bill per billable unit without an IPL bill for the period; amount = sum of its components.
  -- Units whose components are all exempted (total 0) get no bill.
  with candidates as (
    select u.estate_id, u.id as unit_id, u.rt_id, u.block_id,
           (select coalesce(sum(c.amount), 0)
            from private.unit_bill_components(u.estate_id, u.id, p_period) c)::bigint as total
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
  ),
  inserted as (
    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status
    )
    select cd.estate_id, cd.unit_id, cd.rt_id, cd.block_id, 'ipl', p_period,
           'IPL ' || to_char(p_period, 'MM/YYYY'), cd.total, v_due_date, 'unpaid'
    from candidates cd
    where cd.total > 0
    returning id, unit_id
  ),
  items as (
    insert into public.bill_items (estate_id, bill_id, component_id, name, amount)
    select p_estate_id, i.id, c.component_id, c.name, c.amount
    from inserted i
    cross join lateral private.unit_bill_components(p_estate_id, i.unit_id, p_period) c
    returning bill_id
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
  v_due_day smallint;
  v_start_month date;
  v_target_period date;
  v_due_date date;
  v_total bigint;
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

  -- Rates are those of the current month (as before); at least one active component needs one.
  if not exists (
    select 1
    from public.billing_components c
    join public.billing_rates br on br.component_id = c.id
    where c.estate_id = v_estate_id
      and c.is_active
      and br.effective_from <= v_cur_month
  ) then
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

    select coalesce(sum(c.amount), 0)::bigint into v_total
    from private.unit_bill_components(v_estate_id, p_unit_id, v_target_period, v_cur_month) c;

    -- Every component exempted for this month: nothing to bill.
    if v_total = 0 then
      continue;
    end if;

    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status
    ) values (
      v_estate_id, v_unit.id, v_unit.rt_id, v_unit.block_id, 'ipl', v_target_period,
      'IPL ' || to_char(v_target_period, 'MM/YYYY') || ' (Bayar di Muka)',
      v_total, v_due_date, 'unpaid'
    )
    returning id into v_new_id;

    insert into public.bill_items (estate_id, bill_id, component_id, name, amount)
    select v_estate_id, v_new_id, c.component_id, c.name, c.amount
    from private.unit_bill_components(v_estate_id, p_unit_id, v_target_period, v_cur_month) c;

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
