-- Migration 20261231010100: issuing a month takes over the residents' advance bills for it (D51, revised).
-- A resident may cancel only a bill they added themselves. Once the treasurer (or the monthly run) issues that
-- month, an existing advance bill for it counts as the issued bill, so it can no longer be cancelled and the
-- resident cannot slip out of the month's IPL by having added it early. Same function as in
-- 20261227010100 plus the update at the top.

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
  v_month_name text;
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

  -- A bill a resident added early ("bayar di muka") for this month becomes the treasurer's bill once the month is
  -- issued: it is no longer the resident's to cancel.
  update public.bills
  set is_advance = false,
      description = 'IPL ' || to_char(period, 'MM/YYYY'),
      updated_at = now()
  where estate_id = p_estate_id
    and bill_type = 'ipl'
    and period = p_period
    and is_advance
    and status <> 'cancelled';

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
  v_month_name := (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[extract(month from p_period)::int]
    || ' ' || extract(year from p_period)::int;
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
        'Tagihan IPL ' || v_month_name || ' sudah dibuka',
        'Tagihan sebesar Rp ' || replace(trim(to_char(v_bill.amount, '999,999,999,999')), ',', '.') || ' sudah dibuka untuk dibayar. Jatuh tempo '
          || extract(day from v_due_date)::int || ' '
          || (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[extract(month from v_due_date)::int]
          || ' ' || extract(year from v_due_date)::int || '.',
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
