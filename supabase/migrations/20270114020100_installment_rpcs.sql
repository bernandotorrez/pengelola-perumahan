-- Migration 20270114020100: paying a bill in installments (D60, docs/superpowers/plans/2027-01-10-cicilan-ipl.md, T1.34 Task 2).
-- A bill is settled when the approved allocations add up to its amount (bills.paid_amount = amount). Until then it stays
-- 'unpaid' with paid_amount > 0 ("Dicicil"), so every existing filter on status keeps working.
-- Copies the latest definitions of the functions it changes: submit_payment (20261210002500), approve_payment
-- (20261210002600), record_cash_payment (20261210002800), private.do_void_receipt (20261230010500),
-- private.issue_receipt_for_payment (20261220010400), get_unit_balance (20261210002400), apply_unit_credits (20270112030100).

-- 1. A bill that already took a payment cannot be waived or cancelled; the treasurer settles it with the last
-- installment. (Waiving the remainder is an open decision, plan §6.4.)
create or replace function private.bills_block_when_installments()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.paid_amount > 0
     and new.status in ('waiver_pending', 'waived', 'cancelled')
     and new.status is distinct from old.status then
    raise exception 'billing.bill_has_installments' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger bills_block_when_installments before update of status on public.bills
  for each row execute function private.bills_block_when_installments();

-- 2. Applies one approved allocation to a bill. The caller already holds the row lock and checked the role.
create or replace function private.apply_bill_allocation(p_bill_id uuid, p_amount bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bill public.bills;
  v_new bigint;
begin
  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if p_amount is null or p_amount < 1 or p_amount > v_bill.amount - v_bill.paid_amount then
    raise exception 'billing.amount_exceeds_remaining' using errcode = 'P0001';
  end if;

  v_new := v_bill.paid_amount + p_amount;

  update public.bills
  set paid_amount = v_new,
      status = case when v_new = v_bill.amount then 'paid'::public.bill_status else 'unpaid'::public.bill_status end,
      paid_at = case when v_new = v_bill.amount then now() else v_bill.paid_at end,
      updated_at = now()
  where id = p_bill_id;

  if v_new = v_bill.amount then
    update public.bill_installment_plans
    set status = 'completed'
    where bill_id = p_bill_id and status = 'active';
  end if;
end;
$$;
revoke all on function private.apply_bill_allocation(uuid, bigint) from public, anon, authenticated;

-- 3. submit_payment: optional per-bill amounts and an optional installment plan. The old signature goes, so
-- PostgREST never sees two overloads.
drop function public.submit_payment(uuid, uuid, uuid[], bigint, date, text, text[], uuid);

create or replace function public.submit_payment(
  p_payment_id uuid,
  p_unit_id uuid,
  p_bill_ids uuid[],
  p_amount bigint,
  p_transfer_date date,
  p_sender_bank text default null,
  p_proof_paths text[] default '{}',
  p_cash_account_id uuid default null,
  p_allocations jsonb default null,
  p_plan jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_existing public.payments;
  v_unit public.units;
  v_cash_acc_id uuid;
  v_locked_count integer;
  v_invalid_count integer;
  v_prefix text;
  v_path text;
  v_bend_uids uuid[];
  v_bill record;
  v_enabled boolean;
  v_min bigint;
  v_max smallint;
  v_remaining bigint;
  v_alloc numeric;
  v_rows jsonb := '[]'::jsonb;
  v_sum bigint := 0;
  v_partial boolean := false;
  v_mode text;
  v_count smallint;
  v_elem jsonb;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if p_payment_id is null or p_unit_id is null or p_amount is null or p_amount <= 0 or p_transfer_date is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if p_bill_ids is null or cardinality(p_bill_ids) < 1 or cardinality(p_proof_paths) not between 1 and 3 then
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

  -- Idempotency check on p_payment_id
  select * into v_existing from public.payments where id = p_payment_id;
  if v_existing.id is not null then
    if v_existing.submitted_by = v_uid then
      return v_existing.id;
    end if;
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_unit from public.units where id = p_unit_id;
  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (p_unit_id = any(private.my_unit_ids())) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_prefix := v_estate_id::text || '/' || p_unit_id::text || '/' || p_payment_id::text || '/';
  foreach v_path in array p_proof_paths loop
    if v_path is null or left(v_path, length(v_prefix)) <> v_prefix then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
  end loop;

  if p_cash_account_id is not null then
    v_cash_acc_id := p_cash_account_id;
  else
    select default_payment_cash_account_id into v_cash_acc_id
    from public.estate_settings
    where estate_id = v_estate_id;
  end if;

  if v_cash_acc_id is null or not exists (
    select 1 from public.cash_accounts ca
    where ca.id = v_cash_acc_id
      and ca.estate_id = v_estate_id
      and ca.is_active = true
      and ca.is_payment_destination = true
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select installments_enabled, installment_min_amount, installment_max_count
  into v_enabled, v_min, v_max
  from public.estate_settings
  where estate_id = v_estate_id;

  -- Lock selected bills for update and verify every single bill belongs to unit and is unpaid
  select count(*)::int, count(*) filter (where b.unit_id <> p_unit_id or b.status <> 'unpaid' or b.estate_id <> v_estate_id)::int
  into v_locked_count, v_invalid_count
  from (
    select id, estate_id, unit_id, status
    from public.bills
    where id = any(p_bill_ids)
    order by id
    for update
  ) b;

  if v_locked_count <> (select count(distinct bid)::int from unnest(p_bill_ids) as bid)
     or coalesce(v_invalid_count, 0) > 0 then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  -- What each bill takes: the amount named in p_allocations, otherwise everything still owed on it.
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
      v_partial := true;
    end if;

    v_sum := v_sum + v_alloc;
    v_rows := v_rows || jsonb_build_object('bill_id', v_bill.id, 'amount', v_alloc::bigint);
  end loop;

  if p_allocations is not null and v_sum > p_amount then
    raise exception 'billing.amount_mismatch' using errcode = 'P0001';
  end if;

  if p_plan is not null then
    if not coalesce(v_enabled, false) then
      raise exception 'billing.installments_disabled' using errcode = 'P0001';
    end if;
    if jsonb_typeof(p_plan) <> 'object' or cardinality(p_bill_ids) <> 1 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_mode := p_plan ->> 'mode';
    if v_mode not in ('flexible', 'fixed') then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    if v_mode = 'fixed' then
      if jsonb_typeof(p_plan -> 'count') <> 'number'
         or (p_plan ->> 'count')::numeric <> trunc((p_plan ->> 'count')::numeric)
         or (p_plan ->> 'count')::numeric not between 2 and v_max then
        raise exception 'common.invalid_input' using errcode = 'P0001';
      end if;
      v_count := (p_plan ->> 'count')::smallint;
    end if;
  end if;

  insert into public.payments (
    id, estate_id, unit_id, rt_id, submitted_by, method, amount,
    transfer_date, sender_bank, proof_paths, cash_account_id, status
  ) values (
    p_payment_id, v_estate_id, p_unit_id, v_unit.rt_id, v_uid, 'transfer', p_amount,
    p_transfer_date, nullif(trim(coalesce(p_sender_bank, '')), ''), p_proof_paths, v_cash_acc_id, 'pending'
  );

  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
  select v_estate_id, p_payment_id, (elem ->> 'bill_id')::uuid, (elem ->> 'amount')::bigint
  from jsonb_array_elements(v_rows) elem;

  update public.bills
  set status = 'pending_verification',
      updated_at = now()
  where id = any(p_bill_ids);

  if p_plan is not null then
    insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
    values (v_estate_id, p_bill_ids[1], p_unit_id, v_mode, v_count)
    on conflict (bill_id) where status = 'active' do nothing;
  end if;

  select coalesce(array_agg(distinct ur.user_id), '{}'::uuid[]) into v_bend_uids
  from public.user_roles ur
  where ur.estate_id = v_estate_id
    and ur.role = 'bendahara'
    and ur.revoked_at is null
    and ur.user_id <> v_uid;

  perform private.notify_users(
    v_estate_id,
    v_bend_uids,
    'payment',
    'Pembayaran baru menunggu verifikasi',
    'Rumah ' || v_unit.label || ' mengirim bukti transfer Rp ' || trim(to_char(p_amount, '999G999G999'))
      || case when v_partial then ' (cicilan).' else '.' end,
    '/admin/tagihan/verifikasi',
    jsonb_build_object('payment_id', p_payment_id, 'unit_id', p_unit_id),
    'normal',
    true
  );

  return p_payment_id;
end;
$$;
revoke execute on function public.submit_payment(uuid, uuid, uuid[], bigint, date, text, text[], uuid, jsonb, jsonb) from public, anon;
grant execute on function public.submit_payment(uuid, uuid, uuid[], bigint, date, text, text[], uuid, jsonb, jsonb) to authenticated;

-- 4. approve_payment: the treasurer may name the bill (month) and the amount for each allocation. Without
-- p_allocations the allocations the resident submitted are approved as they are.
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
      'Pembayaran ' || upper(v_cat_rec.cat_code) || ' rumah ' || v_unit.label,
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

-- 5. record_cash_payment: optional per-bill amounts (the treasurer picks the month and the amount).
drop function public.record_cash_payment(uuid, uuid[], bigint, uuid, text);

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
      'Pembayaran tunai ' || upper(v_cat_rec.cat_code) || ' rumah ' || v_unit.label,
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

-- 6. Voiding a receipt takes its allocations back off the bills. A settled bill reopens; a bill that is still
-- being paid keeps its status. A plan that had completed becomes active again.
create or replace function private.do_void_receipt(p_receipt_id uuid, p_reason text, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_receipt public.receipts;
  v_pay public.payments;
  v_uc record;
begin
  select * into v_receipt from public.receipts where id = p_receipt_id for update;
  if v_receipt.id is null or v_receipt.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_receipt.voided_at is not null then
    raise exception 'billing.payment_not_pending' using errcode = 'P0001';
  end if;

  select * into v_pay from public.payments where id = v_receipt.payment_id for update;

  update public.receipts
  set voided_at = now(),
      void_reason = trim(p_reason)
  where id = p_receipt_id;

  -- Closed period guard on cash_transactions will reject with 'billing.period_closed' if closed
  update public.cash_transactions
  set status = 'void',
      void_reason = trim(p_reason),
      voided_by = p_actor,
      voided_at = now(),
      updated_at = now()
  where payment_id = v_pay.id
    and status <> 'void';

  for v_uc in
    select unit_id, amount
    from public.unit_credits
    where source_payment_id = v_pay.id
       or applied_payment_id = v_pay.id
  loop
    insert into public.unit_credits (
      estate_id, unit_id, amount, note, created_by
    ) values (
      v_estate_id, v_uc.unit_id, -v_uc.amount,
      'Pembalikan void kuitansi ' || v_receipt.number || ': ' || trim(p_reason),
      p_actor
    );
  end loop;

  update public.payments
  set status = 'cancelled',
      note = coalesce(note || ' ', '') || '[VOID: ' || trim(p_reason) || ']',
      updated_at = now()
  where id = v_pay.id;

  update public.bills b
  set paid_amount = greatest(b.paid_amount - pa.amount, 0),
      status = case when b.status = 'paid' then 'unpaid'::public.bill_status else b.status end,
      paid_at = case when b.status = 'paid' then null else b.paid_at end,
      updated_at = now()
  from public.payment_allocations pa
  where pa.payment_id = v_pay.id
    and b.id = pa.bill_id
    and b.status in ('paid', 'unpaid', 'pending_verification');

  update public.bill_installment_plans p
  set status = 'active'
  where p.status = 'completed'
    and p.bill_id in (select bill_id from public.payment_allocations where payment_id = v_pay.id)
    and not exists (
      select 1 from public.bill_installment_plans o
      where o.bill_id = p.bill_id and o.status = 'active'
    );
end;
$$;
revoke all on function private.do_void_receipt(uuid, text, uuid) from public, anon, authenticated;

-- 7. Receipt snapshot: each item also says how much of the bill was paid before and after, what remains,
-- which installment this was and whether the bill is now settled. total stays the amount of the payment.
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
        'amount', pa.amount,
        'bill_amount', b.amount,
        'paid_before', b.paid_amount - pa.amount,
        'paid_after', b.paid_amount,
        'remaining', b.amount - b.paid_amount,
        'installment_no', (
          select count(*)
          from public.payment_allocations pa2
          join public.payments p2 on p2.id = pa2.payment_id
          where pa2.bill_id = b.id
            and p2.status = 'approved'
            and p2.created_at <= v_pay.created_at
        ),
        'is_settled', b.paid_amount = b.amount,
        'components', coalesce((
          select jsonb_agg(
            jsonb_build_object('name', bi.name, 'amount', bi.amount)
            order by bc.sort_order, bc.created_at
          )
          from public.bill_items bi
          join public.billing_components bc on bc.id = bi.component_id
          where bi.bill_id = b.id
        ), '[]'::jsonb)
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

-- 8. get_unit_balance: unpaid_total is now what is still owed (amount minus paid so far), plus three new keys.
create or replace function public.get_unit_balance(p_unit_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_unit public.units;
  v_is_full_view boolean;
  v_move_in date := coalesce(private.my_move_in(), '1900-01-01'::date);
  v_unpaid_count integer;
  v_unpaid_total bigint;
  v_pending_total bigint;
  v_waiver_pending_total bigint;
  v_credit_balance bigint;
  v_inst_count integer;
  v_inst_paid bigint;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_unit from public.units where id = p_unit_id;
  if v_unit.id is null or v_unit.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not (
    p_unit_id = any(private.my_unit_ids())
    or private.has_any_role(array['bendahara','ketua_rw','super_admin'])
    or v_unit.rt_id = any(private.rt_scopes())
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  v_is_full_view := (
    p_unit_id = any(private.my_owned_unit_ids())
    or private.has_any_role(array['bendahara','ketua_rw','super_admin'])
    or v_unit.rt_id = any(private.rt_scopes())
  );

  select
    count(*) filter (where status = 'unpaid')::int,
    coalesce(sum(amount - paid_amount) filter (where status = 'unpaid'), 0)::bigint,
    coalesce(sum(amount - paid_amount) filter (where status = 'pending_verification'), 0)::bigint,
    coalesce(sum(amount - paid_amount) filter (where status = 'waiver_pending'), 0)::bigint,
    count(*) filter (where status in ('unpaid', 'pending_verification') and paid_amount > 0)::int,
    coalesce(sum(paid_amount) filter (where status in ('unpaid', 'pending_verification') and paid_amount > 0), 0)::bigint
  into v_unpaid_count, v_unpaid_total, v_pending_total, v_waiver_pending_total, v_inst_count, v_inst_paid
  from public.bills b
  where b.unit_id = p_unit_id
    and (
      v_is_full_view
      or coalesce(b.period, (b.created_at at time zone 'Asia/Jakarta')::date) >= v_move_in
    );

  select coalesce(sum(amount), 0)::bigint into v_credit_balance
  from public.unit_credits
  where unit_id = p_unit_id;

  return jsonb_build_object(
    'unit_id', p_unit_id,
    'unpaid_count', coalesce(v_unpaid_count, 0),
    'unpaid_total', coalesce(v_unpaid_total, 0),
    'pending_total', coalesce(v_pending_total, 0),
    'waiver_pending_total', coalesce(v_waiver_pending_total, 0),
    'credit_balance', coalesce(v_credit_balance, 0),
    'remaining_total', coalesce(v_unpaid_total, 0) + coalesce(v_pending_total, 0) + coalesce(v_waiver_pending_total, 0),
    'installment_bill_count', coalesce(v_inst_count, 0),
    'paid_in_installments_total', coalesce(v_inst_paid, 0)
  );
end;
$$;
revoke execute on function public.get_unit_balance(uuid) from public, anon;
grant execute on function public.get_unit_balance(uuid) to authenticated;

-- 9. apply_unit_credits (as in 20270112030100) pays what is still owed on a bill, not its full amount.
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
  v_rem bigint;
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
        and amount > paid_amount
        and bill_type <> 'umkm_ad'
      order by coalesce(period, due_date) asc, created_at asc
      for update
    loop
      v_rem := v_bill.amount - v_bill.paid_amount;
      exit when v_credit < v_rem;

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
        v_unit.estate_id, v_unit.id, v_unit.rt_id, null, 'credit', v_rem,
        v_default_acc, 'approved', v_caller, now(), 'Pemakaian saldo deposit rumah otomatis'
      ) returning id into v_pay_id;

      insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
      values (v_unit.estate_id, v_pay_id, v_bill.id, v_rem);

      perform private.apply_bill_allocation(v_bill.id, v_rem);

      insert into public.unit_credits (
        estate_id, unit_id, amount, applied_payment_id, note, created_by
      ) values (
        v_unit.estate_id, v_unit.id, -v_rem, v_pay_id,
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
            v_unit.estate_id, v_default_acc, v_cat_dep_out, 'out', v_rem, v_trx_date,
            'Reklasifikasi pemakaian deposit tagihan rumah', v_pay_id, 'posted', true, v_caller
          ),
          (
            v_unit.estate_id, v_default_acc, v_cat_in, 'in', v_rem, v_trx_date,
            'Pelunasan IPL dari saldo deposit rumah', v_pay_id, 'posted', true, v_caller
          );
      end if;

      v_credit := v_credit - v_rem;
      v_paid_count := v_paid_count + 1;
    end loop;
  end loop;

  return v_paid_count;
end;
$$;
revoke execute on function public.apply_unit_credits(uuid) from public, anon;
grant execute on function public.apply_unit_credits(uuid) to authenticated;

-- 10. cancel_installment_plan: the resident of the house or the treasurer ends the plan. The amount already
-- paid stays; the bill can still be paid in parts or in full.
create or replace function public.cancel_installment_plan(p_bill_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_plan public.bill_installment_plans;
  v_is_treasurer boolean;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_bill_id is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  v_is_treasurer := private.aal2()
    and (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin'));
  if not (v_is_treasurer or v_bill.unit_id = any(private.my_unit_ids())) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  select * into v_plan
  from public.bill_installment_plans
  where bill_id = p_bill_id and status = 'active'
  for update;
  if v_plan.id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status = 'pending_verification' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  update public.bill_installment_plans
  set status = 'cancelled',
      cancelled_reason = coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Dibatalkan')
  where id = v_plan.id;
end;
$$;
revoke execute on function public.cancel_installment_plan(uuid, text) from public, anon;
grant execute on function public.cancel_installment_plan(uuid, text) to authenticated;
