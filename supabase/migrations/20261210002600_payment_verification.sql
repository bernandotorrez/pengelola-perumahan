-- Migration 002600: Treasurer payment verification (approve_payment, reject_payment, allocations, excess deposit) (docs/06 §2, 07 §2.2, T1.18)

-- Allow removing unselected temporary allocations ONLY while parent payment is still pending
drop trigger if exists prevent_delete on public.payment_allocations;

create or replace function private.prevent_approved_allocation_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.payments p
    where p.id = old.payment_id
      and p.status = 'approved'
  ) then
    raise exception 'delete_not_allowed' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

create trigger prevent_delete
  before delete on public.payment_allocations
  for each row execute function private.prevent_approved_allocation_delete();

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
           coalesce(sum(b.amount), 0)::bigint
    into v_selected_ids, v_allocated_sum
    from (
      select b.id, b.amount, b.period, b.due_date, b.created_at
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

    select coalesce(array_agg(distinct (elem ->> 'bill_id')::uuid), '{}'::uuid[])
    into v_selected_ids
    from jsonb_array_elements(p_allocations) as elem;

    if cardinality(v_selected_ids) = 0 then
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

    select coalesce(sum(b.amount), 0)::bigint
    into v_allocated_sum
    from (
      select b.id, b.amount
      from public.bills b
      where b.id = any(v_selected_ids)
      order by b.id
      for update
    ) b;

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
    select v_estate_id, p_payment_id, b.id, b.amount
    from public.bills b
    where b.id = any(v_selected_ids)
    on conflict (payment_id, bill_id) do update
      set amount = excluded.amount;
  end if;

  update public.bills
  set status = 'paid',
      paid_at = now(),
      updated_at = now()
  where id = any(v_selected_ids);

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

  v_recipients := private.get_unit_bill_recipients(v_pay.unit_id);
  if v_pay.submitted_by is not null and not (v_pay.submitted_by = any(v_recipients)) then
    v_recipients := array_append(v_recipients, v_pay.submitted_by);
  end if;

  perform private.notify_users(
    v_estate_id,
    v_recipients,
    'payment',
    'Pembayaran diterima — ' || v_unit.label,
    'Kuitansi ' || v_receipt.number || ' telah diterbitkan.',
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

create or replace function public.reject_payment(
  p_payment_id uuid,
  p_reason_code text,
  p_reason_text text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_pay public.payments;
  v_unit public.units;
  v_reason text;
  v_recipients uuid[];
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

  v_reason := nullif(trim(coalesce(p_reason_text, '')), '');
  if v_reason is null then
    v_reason := case p_reason_code
      when 'amount_mismatch' then 'Nominal tidak sesuai'
      when 'unreadable' then 'Bukti tidak terbaca'
      when 'not_received' then 'Transfer belum masuk'
      else nullif(trim(coalesce(p_reason_code, '')), '')
    end;
  end if;

  if v_reason is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_unit from public.units where id = v_pay.unit_id;

  update public.payments
  set status = 'rejected',
      rejection_reason = v_reason,
      reviewed_by = v_uid,
      reviewed_at = now(),
      updated_at = now()
  where id = p_payment_id;

  update public.bills
  set status = 'unpaid',
      updated_at = now()
  where id in (
    select bill_id from public.payment_allocations
    where payment_id = p_payment_id
  )
    and status = 'pending_verification';

  v_recipients := private.get_unit_bill_recipients(v_pay.unit_id);
  if v_pay.submitted_by is not null and not (v_pay.submitted_by = any(v_recipients)) then
    v_recipients := array_append(v_recipients, v_pay.submitted_by);
  end if;

  perform private.notify_users(
    v_estate_id,
    v_recipients,
    'payment',
    'Pembayaran ditolak — ' || v_unit.label,
    'Alasan: ' || v_reason,
    '/tagihan/riwayat',
    jsonb_build_object('payment_id', p_payment_id),
    'normal',
    true
  );
end;
$$;
revoke execute on function public.reject_payment(uuid, text, text) from public, anon;
grant execute on function public.reject_payment(uuid, text, text) to authenticated;
