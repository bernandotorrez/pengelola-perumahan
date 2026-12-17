-- Migration 20261229010100: a resident can cancel an advance bill that is still unpaid (docs D51).
-- "Bayar di muka" issues the coming months' bills at once. A resident who adds three months and then does not pay
-- is left with three unpaid bills on the dashboard. Advance bills are therefore marked, and the resident can cancel
-- one that is still unpaid. A cancelled bill is kept (status cancelled with a reason), never deleted, and the
-- month can be added again or is issued normally by the monthly run.

alter table public.bills add column is_advance boolean not null default false;
update public.bills set is_advance = true where bill_type = 'ipl' and description like '% (Bayar di Muka)';

-- create_advance_bills as in 20261220010300, plus the marker.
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
      estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status, is_advance
    ) values (
      v_estate_id, v_unit.id, v_unit.rt_id, v_unit.block_id, 'ipl', v_target_period,
      'IPL ' || to_char(v_target_period, 'MM/YYYY') || ' (Bayar di Muka)',
      v_total, v_due_date, 'unpaid', true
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

create or replace function public.cancel_advance_bill(p_bill_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_bill public.bills;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_bill_id is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  -- Only someone who lives in (or owns) the house.
  if not (v_bill.unit_id = any(private.my_unit_ids())) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  -- Only a bill the resident added themselves; the treasurer's bills are cancelled by the treasurer.
  if not v_bill.is_advance then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;
  -- Only while nothing has been sent for it: a payment waiting for verification keeps the bill.
  if v_bill.status <> 'unpaid' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  update public.bills
  set status = 'cancelled',
      cancelled_reason = 'Dibatalkan oleh warga',
      updated_at = now()
  where id = p_bill_id;
end;
$$;
revoke execute on function public.cancel_advance_bill(uuid) from public, anon;
grant execute on function public.cancel_advance_bill(uuid) to authenticated;
