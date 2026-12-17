-- A resident could "Hapus" a monthly IPL bill that had been issued: a bill added early with "Bayar di muka" kept its
-- advance flag when the month was issued before issuing started adopting such bills (20261231010100), and nothing
-- looked at whether the month had been issued when cancelling. Two changes:
--   1. every advance-flagged IPL bill whose month has been issued (another house holds the treasurer's bill for the
--      same period) becomes an ordinary bill: flag off, "(Bayar di Muka)" label gone;
--   2. cancel_advance_bill refuses a bill of an issued month (billing.month_issued), whatever its flag says.

update public.bills b
set is_advance = false,
    description = regexp_replace(b.description, ' \(Bayar di Muka\)$', ''),
    updated_at = now()
where b.is_advance
  and b.bill_type = 'ipl'
  and b.status <> 'cancelled'
  and exists (
    select 1 from public.bills o
    where o.estate_id = b.estate_id and o.bill_type = 'ipl' and o.period = b.period
      and not o.is_advance and o.status <> 'cancelled' and o.id <> b.id
  );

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
  -- Once the month has been issued to the estate (another house has the treasurer's bill for it) this is the month's
  -- IPL, not a bill the resident added early: it stays.
  if exists (
    select 1 from public.bills o
    where o.estate_id = v_bill.estate_id and o.bill_type = 'ipl' and o.period = v_bill.period
      and not o.is_advance and o.status <> 'cancelled' and o.id <> v_bill.id
  ) then
    raise exception 'billing.month_issued' using errcode = 'P0001';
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
