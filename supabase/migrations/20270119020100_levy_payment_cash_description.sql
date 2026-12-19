-- Migration 20270119020100: the cash book names an incidental levy payment after the levy.
-- A levy payment used to read "Pembayaran LEVY rumah A-11" in the daily cash book. It now reads
-- "Pembayaran Iuran Insidental: <levy name> rumah A-11" (several levies of one payment are joined by a comma).
-- IPL keeps "Pembayaran IPL rumah ...". Cash payments recorded by the treasurer follow the same wording.
-- Recreates approve_payment and record_cash_payment (copies of 20270114020100) with the new wording, and rewrites
-- the description of existing transactions in months that are not closed yet (closed months stay untouched).

create or replace function private.payment_category_label(p_payment_id uuid, p_cat_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case p_cat_code
    when 'ipl' then 'IPL'
    when 'levy' then coalesce(
      (
        select 'Iuran Insidental: ' || left(string_agg(distinct coalesce(nullif(trim(l.name), ''), b.description), ', '), 300)
        from public.payment_allocations pa
        join public.bills b on b.id = pa.bill_id
        left join public.levies l on l.id = b.levy_id
        where pa.payment_id = p_payment_id and b.bill_type = 'levy'
          and coalesce(nullif(trim(l.name), ''), b.description) is not null
      ),
      'Iuran Insidental'
    )
    else upper(p_cat_code)
  end;
$$;
revoke all on function private.payment_category_label(uuid, text) from public, anon, authenticated;

create or replace function public.approve_payment(
  p_payment_id uuid,
  p_allocations jsonb default null
)
returns public.receipts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_pay public.payments;
  v_unit public.units;
  v_selected_ids uuid[];
  v_allocated_sum bigint;
  v_remainder bigint;
  v_cash_acc_id uuid;
  v_trx_date date;
  v_cat_rec record;
  v_cat_dep_in uuid;
  v_receipt public.receipts;
  v_recipients uuid[];
  v_row record;
  v_left bigint;
  v_rows jsonb;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_pay from public.payments where id = p_payment_id for update;
  if v_pay.id is null or v_pay.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_pay.status <> 'pending' then
    raise exception 'billing.payment_not_pending' using errcode = 'P0001';
  end if;

  if v_pay.submitted_by is not null and v_pay.submitted_by = v_uid then
    raise exception 'billing.self_review_forbidden' using errcode = 'P0001';
  end if;

  select * into v_unit from public.units where id = v_pay.unit_id;

  if p_allocations is null then
    select coalesce(array_agg(b.id order by coalesce(b.period, b.due_date) asc, b.created_at asc), '{}'::uuid[]),
           coalesce(sum(b.alloc_amount), 0)::bigint
    into v_selected_ids, v_allocated_sum
    from (
      select b.id, pa.amount as alloc_amount, b.period, b.due_date, b.created_at
      from public.bills b
      join public.payment_allocations pa on pa.bill_id = b.id
      where pa.payment_id = p_payment_id
      order by b.id
      for update of b
    ) b;

    if cardinality(v_selected_ids) = 0 or v_pay.amount < v_allocated_sum then
      raise exception 'billing.amount_mismatch' using errcode = 'P0001';
    end if;
  else
    if jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from jsonb_array_elements(p_allocations) elem
      where jsonb_typeof(elem) <> 'object'
         or jsonb_typeof(elem -> 'bill_id') <> 'string'
         or (elem ? 'amount' and elem -> 'amount' <> 'null'::jsonb and jsonb_typeof(elem -> 'amount') <> 'number')
         or (jsonb_typeof(elem -> 'amount') = 'number'
             and (elem ->> 'amount')::numeric <> trunc((elem ->> 'amount')::numeric))
    ) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    select coalesce(array_agg(distinct (elem ->> 'bill_id')::uuid), '{}'::uuid[])
    into v_selected_ids
    from jsonb_array_elements(p_allocations) as elem;

    if cardinality(v_selected_ids) = 0 or cardinality(v_selected_ids) <> jsonb_array_length(p_allocations) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;

    if exists (
      select 1 from unnest(v_selected_ids) as sid
      where not exists (
        select 1 from public.bills b
        where b.id = sid
          and b.estate_id = v_estate_id
          and b.unit_id = v_pay.unit_id
          and b.status in ('pending_verification', 'unpaid')
      )
    ) then
      raise exception 'billing.bill_not_payable' using errcode = 'P0001';
    end if;

    perform 1 from public.bills where id = any(v_selected_ids) order by id for update;

    -- Amount per bill: the one named, otherwise everything still owed on it.
    select jsonb_agg(jsonb_build_object(
             'bill_id', b.id,
             'amount', case when jsonb_typeof(elem -> 'amount') = 'number'
                            then (elem ->> 'amount')::bigint
                            else b.amount - b.paid_amount end))
    into v_rows
    from jsonb_array_elements(p_allocations) elem
    join public.bills b on b.id = (elem ->> 'bill_id')::uuid;

    if exists (
      select 1
      from jsonb_to_recordset(v_rows) as a(bill_id uuid, amount bigint)
      join public.bills b on b.id = a.bill_id
      where a.amount < 1 or a.amount > b.amount - b.paid_amount
    ) then
      raise exception 'billing.amount_exceeds_remaining' using errcode = 'P0001';
    end if;

    select coalesce(sum(a.amount), 0)::bigint into v_allocated_sum
    from jsonb_to_recordset(v_rows) as a(bill_id uuid, amount bigint);

    if v_pay.amount < v_allocated_sum then
      raise exception 'billing.amount_mismatch' using errcode = 'P0001';
    end if;

    -- Return unselected pending bills to unpaid
    update public.bills
    set status = 'unpaid',
        updated_at = now()
    where id in (
      select pa.bill_id
      from public.payment_allocations pa
      where pa.payment_id = p_payment_id
        and not (pa.bill_id = any(v_selected_ids))
    )
      and status = 'pending_verification';

    delete from public.payment_allocations
    where payment_id = p_payment_id
      and not (bill_id = any(v_selected_ids));

    insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
    select v_estate_id, p_payment_id, a.bill_id, a.amount
    from jsonb_to_recordset(v_rows) as a(bill_id uuid, amount bigint)
    on conflict (payment_id, bill_id) do update
      set amount = excluded.amount;
  end if;

  -- Every allocation must fit what is still owed; the last installment of a bill may be below the minimum.
  for v_row in
    select pa.bill_id, pa.amount, b.amount - b.paid_amount as remaining
    from public.payment_allocations pa
    join public.bills b on b.id = pa.bill_id
    where pa.payment_id = p_payment_id
  loop
    if v_row.amount > v_row.remaining then
      raise exception 'billing.amount_exceeds_remaining' using errcode = 'P0001';
    end if;
    perform private.apply_bill_allocation(v_row.bill_id, v_row.amount);
  end loop;

  update public.payments
  set status = 'approved',
      reviewed_by = v_uid,
      reviewed_at = now(),
      updated_at = now()
  where id = p_payment_id;

  select coalesce(
    v_pay.cash_account_id,
    es.default_payment_cash_account_id,
    (select id from public.cash_accounts where estate_id = v_estate_id and is_active = true order by is_payment_destination desc, created_at asc limit 1)
  ) into v_cash_acc_id
  from public.estate_settings es
  where es.estate_id = v_estate_id;

  v_trx_date := coalesce(v_pay.transfer_date, (now() at time zone 'Asia/Jakarta')::date);

  for v_cat_rec in
    select
      case b.bill_type
        when 'ipl' then 'ipl'
        when 'levy' then 'levy'
        when 'asset_rental' then 'asset_rental'
      end as cat_code,
      sum(pa.amount)::bigint as cat_total
    from public.payment_allocations pa
    join public.bills b on b.id = pa.bill_id
    where pa.payment_id = p_payment_id
    group by 1
  loop
    insert into public.cash_transactions (
      estate_id, cash_account_id, category_id, direction, amount, trx_date,
      description, payment_id, status, is_reclassification, created_by
    )
    select
      v_estate_id,
      v_cash_acc_id,
      cc.id,
      'in',
      v_cat_rec.cat_total,
      v_trx_date,
      'Pembayaran ' || private.payment_category_label(p_payment_id, v_cat_rec.cat_code) || ' rumah ' || v_unit.label,
      p_payment_id,
      'posted',
      false,
      v_uid
    from public.cash_categories cc
    where cc.estate_id = v_estate_id
      and cc.code = v_cat_rec.cat_code;
  end loop;

  v_remainder := v_pay.amount - v_allocated_sum;
  if v_remainder > 0 then
    insert into public.unit_credits (
      estate_id, unit_id, amount, source_payment_id, note, created_by
    ) values (
      v_estate_id, v_pay.unit_id, v_remainder, p_payment_id,
      'Kelebihan bayar / kode unik rumah ' || v_unit.label, v_uid
    );

    select id into v_cat_dep_in
    from public.cash_categories
    where estate_id = v_estate_id and code = 'unit_deposit_in';

    if v_cat_dep_in is not null then
      insert into public.cash_transactions (
        estate_id, cash_account_id, category_id, direction, amount, trx_date,
        description, payment_id, status, is_reclassification, created_by
      ) values (
        v_estate_id, v_cash_acc_id, v_cat_dep_in, 'in', v_remainder, v_trx_date,
        'Titipan kelebihan bayar rumah ' || v_unit.label, p_payment_id, 'posted', false, v_uid
      );
    end if;
  end if;

  v_receipt := private.issue_receipt_for_payment(p_payment_id, v_uid);

  select coalesce(sum(b.amount - b.paid_amount), 0)::bigint into v_left
  from public.payment_allocations pa
  join public.bills b on b.id = pa.bill_id
  where pa.payment_id = p_payment_id;

  v_recipients := private.get_unit_bill_recipients(v_pay.unit_id);
  if v_pay.submitted_by is not null and not (v_pay.submitted_by = any(v_recipients)) then
    v_recipients := array_append(v_recipients, v_pay.submitted_by);
  end if;

  perform private.notify_users(
    v_estate_id,
    v_recipients,
    'payment',
    case when v_left > 0 then 'Cicilan diterima — ' else 'Pembayaran diterima — ' end || v_unit.label,
    'Kuitansi ' || v_receipt.number || ' telah diterbitkan.'
      || case when v_left > 0 then ' Sisa tagihan Rp ' || trim(to_char(v_left, '999G999G999')) || '.' else '' end,
    '/kuitansi/' || v_receipt.id::text,
    jsonb_build_object('payment_id', p_payment_id, 'receipt_id', v_receipt.id),
    'normal',
    true
  );

  return v_receipt;
end;
$$;
revoke execute on function public.approve_payment(uuid, jsonb) from public, anon;
grant execute on function public.approve_payment(uuid, jsonb) to authenticated;

create or replace function public.record_cash_payment(
  p_unit_id uuid,
  p_bill_ids uuid[],
  p_amount bigint,
  p_cash_account_id uuid,
  p_note text default null,
  p_allocations jsonb default null
)
returns public.receipts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_unit public.units;
  v_locked_count integer;
  v_invalid_count integer;
  v_allocated_sum bigint := 0;
  v_remainder bigint;
  v_pay_id uuid;
  v_trx_date date := (now() at time zone 'Asia/Jakarta')::date;
  v_cat_rec record;
  v_cat_dep_in uuid;
  v_receipt public.receipts;
  v_recipients uuid[];
  v_bill record;
  v_enabled boolean;
  v_min bigint;
  v_remaining bigint;
  v_alloc numeric;
  v_rows jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_left bigint;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_unit_id is null or p_amount is null or p_amount <= 0 or cardinality(p_bill_ids) < 1 or p_cash_account_id is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if p_allocations is not null then
    if jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    for v_elem in select * from jsonb_array_elements(p_allocations) loop
      if jsonb_typeof(v_elem) <> 'object'
         or jsonb_typeof(v_elem -> 'bill_id') <> 'string'
         or jsonb_typeof(v_elem -> 'amount') <> 'number'
         or not ((v_elem ->> 'bill_id')::uuid = any(p_bill_ids)) then
        raise exception 'common.invalid_input' using errcode = 'P0001';
      end if;
    end loop;
    if (select count(distinct elem ->> 'bill_id') from jsonb_array_elements(p_allocations) elem)
       <> jsonb_array_length(p_allocations) then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
  end if;

  select * into v_unit from public.units where id = p_unit_id;
  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.cash_accounts ca
    where ca.id = p_cash_account_id
      and ca.estate_id = v_estate_id
      and ca.is_active = true
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select installments_enabled, installment_min_amount into v_enabled, v_min
  from public.estate_settings where estate_id = v_estate_id;

  select
    count(*)::int,
    count(*) filter (where b.unit_id <> p_unit_id or b.status <> 'unpaid' or b.estate_id <> v_estate_id)::int
  into v_locked_count, v_invalid_count
  from (
    select id, estate_id, unit_id, status, amount
    from public.bills
    where id = any(p_bill_ids)
    order by id
    for update
  ) b;

  if v_locked_count <> (select count(distinct bid)::int from unnest(p_bill_ids) as bid)
     or coalesce(v_invalid_count, 0) > 0 then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  for v_bill in
    select id, amount, paid_amount
    from public.bills
    where id = any(p_bill_ids)
    order by id
  loop
    v_remaining := v_bill.amount - v_bill.paid_amount;
    select (elem ->> 'amount')::numeric into v_alloc
    from jsonb_array_elements(coalesce(p_allocations, '[]'::jsonb)) elem
    where (elem ->> 'bill_id')::uuid = v_bill.id;
    if not found then
      v_alloc := v_remaining;
    end if;

    if v_alloc is null or v_alloc <> trunc(v_alloc) or v_alloc < 1 or v_alloc > v_remaining then
      raise exception 'billing.amount_exceeds_remaining' using errcode = 'P0001';
    end if;

    if v_alloc < v_remaining then
      if not coalesce(v_enabled, false) then
        raise exception 'billing.installments_disabled' using errcode = 'P0001';
      end if;
      if v_alloc < v_min then
        raise exception 'billing.installment_below_minimum' using errcode = 'P0001';
      end if;
    end if;

    v_allocated_sum := v_allocated_sum + v_alloc::bigint;
    v_rows := v_rows || jsonb_build_object('bill_id', v_bill.id, 'amount', v_alloc::bigint);
  end loop;

  if p_amount < v_allocated_sum then
    raise exception 'billing.amount_mismatch' using errcode = 'P0001';
  end if;

  insert into public.payments (
    estate_id, unit_id, rt_id, submitted_by, method, amount, transfer_date,
    cash_account_id, status, reviewed_by, reviewed_at, note
  ) values (
    v_estate_id, p_unit_id, v_unit.rt_id, v_uid, 'cash', p_amount, v_trx_date,
    p_cash_account_id, 'approved', v_uid, now(), nullif(trim(coalesce(p_note, '')), '')
  ) returning id into v_pay_id;

  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
  select v_estate_id, v_pay_id, (elem ->> 'bill_id')::uuid, (elem ->> 'amount')::bigint
  from jsonb_array_elements(v_rows) elem;

  for v_bill in
    select (elem ->> 'bill_id')::uuid as bill_id, (elem ->> 'amount')::bigint as amount
    from jsonb_array_elements(v_rows) elem
  loop
    perform private.apply_bill_allocation(v_bill.bill_id, v_bill.amount);
  end loop;

  for v_cat_rec in
    select
      case b.bill_type
        when 'ipl' then 'ipl'
        when 'levy' then 'levy'
        when 'asset_rental' then 'asset_rental'
      end as cat_code,
      sum(pa.amount)::bigint as cat_total
    from public.payment_allocations pa
    join public.bills b on b.id = pa.bill_id
    where pa.payment_id = v_pay_id
    group by 1
  loop
    insert into public.cash_transactions (
      estate_id, cash_account_id, category_id, direction, amount, trx_date,
      description, payment_id, status, is_reclassification, created_by
    )
    select
      v_estate_id,
      p_cash_account_id,
      cc.id,
      'in',
      v_cat_rec.cat_total,
      v_trx_date,
      'Pembayaran tunai ' || private.payment_category_label(v_pay_id, v_cat_rec.cat_code) || ' rumah ' || v_unit.label,
      v_pay_id,
      'posted',
      false,
      v_uid
    from public.cash_categories cc
    where cc.estate_id = v_estate_id
      and cc.code = v_cat_rec.cat_code;
  end loop;

  v_remainder := p_amount - v_allocated_sum;
  if v_remainder > 0 then
    insert into public.unit_credits (
      estate_id, unit_id, amount, source_payment_id, note, created_by
    ) values (
      v_estate_id, p_unit_id, v_remainder, v_pay_id,
      'Kelebihan pembayaran tunai rumah ' || v_unit.label, v_uid
    );

    select id into v_cat_dep_in
    from public.cash_categories
    where estate_id = v_estate_id and code = 'unit_deposit_in';

    if v_cat_dep_in is not null then
      insert into public.cash_transactions (
        estate_id, cash_account_id, category_id, direction, amount, trx_date,
        description, payment_id, status, is_reclassification, created_by
      ) values (
        v_estate_id, p_cash_account_id, v_cat_dep_in, 'in', v_remainder, v_trx_date,
        'Titipan kelebihan bayar tunai rumah ' || v_unit.label, v_pay_id, 'posted', false, v_uid
      );
    end if;
  end if;

  v_receipt := private.issue_receipt_for_payment(v_pay_id, v_uid);

  select coalesce(sum(b.amount - b.paid_amount), 0)::bigint into v_left
  from public.payment_allocations pa
  join public.bills b on b.id = pa.bill_id
  where pa.payment_id = v_pay_id;

  v_recipients := private.get_unit_bill_recipients(p_unit_id);
  perform private.notify_users(
    v_estate_id,
    v_recipients,
    'payment',
    case when v_left > 0 then 'Cicilan tunai diterima — ' else 'Pembayaran tunai diterima — ' end || v_unit.label,
    'Kuitansi ' || v_receipt.number || ' telah diterbitkan.'
      || case when v_left > 0 then ' Sisa tagihan Rp ' || trim(to_char(v_left, '999G999G999')) || '.' else '' end,
    '/kuitansi/' || v_receipt.id::text,
    jsonb_build_object('payment_id', v_pay_id, 'receipt_id', v_receipt.id),
    'normal',
    true
  );

  return v_receipt;
end;
$$;
revoke execute on function public.record_cash_payment(uuid, uuid[], bigint, uuid, text, jsonb) from public, anon;
grant execute on function public.record_cash_payment(uuid, uuid[], bigint, uuid, text, jsonb) to authenticated;

-- Existing transactions: rewrite only where the month is still open (the closed-period guard protects the rest).
update public.cash_transactions t
set description = case
      when t.description like 'Pembayaran tunai LEVY rumah %'
        then 'Pembayaran tunai ' || private.payment_category_label(t.payment_id, 'levy') || substr(t.description, length('Pembayaran tunai LEVY') + 1)
      else 'Pembayaran ' || private.payment_category_label(t.payment_id, 'levy') || substr(t.description, length('Pembayaran LEVY') + 1)
    end
where t.payment_id is not null
  and (t.description like 'Pembayaran LEVY rumah %' or t.description like 'Pembayaran tunai LEVY rumah %')
  and not exists (
    select 1 from public.finance_periods fp
    where fp.estate_id = t.estate_id and fp.period = date_trunc('month', t.trx_date)::date
  );
