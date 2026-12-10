-- Migration 002800: Cash payment, 2-step waivers, bill cancellation, receipt voiding & incidental levies (docs/06 §2, 07 §2.2, T1.20)

create or replace function public.record_cash_payment(
  p_unit_id uuid,
  p_bill_ids uuid[],
  p_amount bigint,
  p_cash_account_id uuid,
  p_note text default null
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
  v_allocated_sum bigint;
  v_remainder bigint;
  v_pay_id uuid;
  v_trx_date date := (now() at time zone 'Asia/Jakarta')::date;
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

  if p_unit_id is null or p_amount is null or p_amount <= 0 or cardinality(p_bill_ids) < 1 or p_cash_account_id is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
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

  select
    count(*)::int,
    count(*) filter (where b.unit_id <> p_unit_id or b.status <> 'unpaid' or b.estate_id <> v_estate_id)::int,
    coalesce(sum(b.amount), 0)::bigint
  into v_locked_count, v_invalid_count, v_allocated_sum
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
  select v_estate_id, v_pay_id, b.id, b.amount
  from public.bills b
  where b.id = any(p_bill_ids);

  update public.bills
  set status = 'paid',
      paid_at = now(),
      updated_at = now()
  where id = any(p_bill_ids);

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

  v_recipients := private.get_unit_bill_recipients(p_unit_id);
  perform private.notify_users(
    v_estate_id,
    v_recipients,
    'payment',
    'Pembayaran tunai diterima — ' || v_unit.label,
    'Kuitansi ' || v_receipt.number || ' telah diterbitkan.',
    '/kuitansi/' || v_receipt.id::text,
    jsonb_build_object('payment_id', v_pay_id, 'receipt_id', v_receipt.id),
    'normal',
    true
  );

  return v_receipt;
end;
$$;
revoke execute on function public.record_cash_payment(uuid, uuid[], bigint, uuid, text) from public, anon;
grant execute on function public.record_cash_payment(uuid, uuid[], bigint, uuid, text) to authenticated;

create or replace function public.waive_bill(
  p_bill_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
  v_rw_uids uuid[];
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

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'unpaid' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  update public.bills
  set status = 'waiver_pending',
      waived_reason = trim(p_reason),
      waived_by = v_uid,
      updated_at = now()
  where id = p_bill_id;

  select coalesce(array_agg(distinct ur.user_id), '{}'::uuid[]) into v_rw_uids
  from public.user_roles ur
  where ur.estate_id = v_estate_id
    and ur.role = 'ketua_rw'
    and ur.revoked_at is null
    and ur.user_id <> v_uid;

  perform private.notify_users(
    v_estate_id,
    v_rw_uids,
    'payment',
    'Pengajuan pembebasan tagihan menunggu persetujuan',
    'Alasan: ' || trim(p_reason),
    '/admin/tagihan',
    jsonb_build_object('bill_id', p_bill_id),
    'normal',
    true
  );
end;
$$;
revoke execute on function public.waive_bill(uuid, text) from public, anon;
grant execute on function public.waive_bill(uuid, text) to authenticated;

create or replace function public.approve_waiver(
  p_bill_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('ketua_rw') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'waiver_pending' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  if v_bill.waived_by is not null and v_bill.waived_by = v_uid then
    raise exception 'billing.self_review_forbidden' using errcode = 'P0001';
  end if;

  update public.bills
  set status = 'waived',
      waive_approved_by = v_uid,
      waived_reason = case
        when nullif(trim(coalesce(p_note, '')), '') is not null
          then v_bill.waived_reason || ' (Ketua RW: ' || trim(p_note) || ')'
        else v_bill.waived_reason
      end,
      updated_at = now()
  where id = p_bill_id;
end;
$$;
revoke execute on function public.approve_waiver(uuid, text) from public, anon;
grant execute on function public.approve_waiver(uuid, text) to authenticated;

create or replace function public.reject_waiver(
  p_bill_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('ketua_rw') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'waiver_pending' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  if v_bill.waived_by is not null and v_bill.waived_by = v_uid then
    raise exception 'billing.self_review_forbidden' using errcode = 'P0001';
  end if;

  update public.bills
  set status = 'unpaid',
      waived_reason = case
        when nullif(trim(coalesce(p_note, '')), '') is not null then trim(p_note)
        else null
      end,
      waived_by = null,
      updated_at = now()
  where id = p_bill_id;
end;
$$;
revoke execute on function public.reject_waiver(uuid, text) from public, anon;
grant execute on function public.reject_waiver(uuid, text) to authenticated;

create or replace function public.cancel_bill(
  p_bill_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_bill public.bills;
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

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_bill from public.bills where id = p_bill_id for update;
  if v_bill.id is null or v_bill.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_bill.status <> 'unpaid' then
    raise exception 'billing.bill_not_payable' using errcode = 'P0001';
  end if;

  update public.bills
  set status = 'cancelled',
      cancelled_reason = trim(p_reason),
      updated_at = now()
  where id = p_bill_id;
end;
$$;
revoke execute on function public.cancel_bill(uuid, text) from public, anon;
grant execute on function public.cancel_bill(uuid, text) to authenticated;

create or replace function public.void_receipt(
  p_receipt_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_receipt public.receipts;
  v_pay public.payments;
  v_uc record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (
    private.has_role_fresh('bendahara')
    or private.has_role_fresh('ketua_rw')
    or private.has_role_fresh('super_admin')
  ) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if nullif(trim(coalesce(p_reason, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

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
      voided_by = v_uid,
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
      v_uid
    );
  end loop;

  update public.payments
  set status = 'cancelled',
      note = coalesce(note || ' ', '') || '[VOID: ' || trim(p_reason) || ']',
      updated_at = now()
  where id = v_pay.id;

  update public.bills
  set status = 'unpaid',
      paid_at = null,
      updated_at = now()
  where id in (
    select bill_id from public.payment_allocations
    where payment_id = v_pay.id
  )
    and status = 'paid';
end;
$$;
revoke execute on function public.void_receipt(uuid, text) from public, anon;
grant execute on function public.void_receipt(uuid, text) to authenticated;

create or replace function public.create_levy(
  p_name text,
  p_description text,
  p_amount bigint,
  p_due_date date,
  p_audience_rt_ids uuid[] default null,
  p_cash_account_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_id uuid;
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

  if nullif(trim(coalesce(p_name, '')), '') is null or p_amount is null or p_amount <= 0 or p_due_date is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  insert into public.levies (
    estate_id, name, description, amount, due_date, audience_rt_ids, cash_account_id, status, created_by
  ) values (
    v_estate_id, trim(p_name), nullif(trim(coalesce(p_description, '')), ''),
    p_amount, p_due_date,
    case when p_audience_rt_ids is null or cardinality(p_audience_rt_ids) = 0 then null else p_audience_rt_ids end,
    p_cash_account_id, 'draft', v_uid
  ) returning id into v_id;

  return v_id;
end;
$$;
revoke execute on function public.create_levy(text, text, bigint, date, uuid[], uuid) from public, anon;
grant execute on function public.create_levy(text, text, bigint, date, uuid[], uuid) to authenticated;

create or replace function public.publish_levy(p_levy_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_levy public.levies;
  v_bill_ids uuid[];
  v_bill record;
  v_uids uuid[];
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

  select * into v_levy from public.levies where id = p_levy_id for update;
  if v_levy.id is null or v_levy.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_levy.status <> 'draft' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  update public.levies
  set status = 'published',
      updated_at = now()
  where id = p_levy_id;

  with inserted as (
    insert into public.bills (
      estate_id, unit_id, rt_id, block_id, bill_type, levy_id, description, amount, due_date, status
    )
    select v_estate_id, u.id, u.rt_id, u.block_id, 'levy', v_levy.id,
           v_levy.name, v_levy.amount, v_levy.due_date, 'unpaid'
    from public.units u
    where u.estate_id = v_estate_id
      and u.is_billable = true
      and (v_levy.audience_rt_ids is null or u.rt_id = any(v_levy.audience_rt_ids))
      and not exists (
        select 1 from public.bills b
        where b.unit_id = u.id
          and b.levy_id = v_levy.id
          and b.status <> 'cancelled'
      )
    returning id, unit_id
  )
  select coalesce(array_agg(id), '{}'::uuid[]) into v_bill_ids from inserted;

  for v_bill in
    select id, unit_id from public.bills where id = any(v_bill_ids)
  loop
    v_uids := private.get_unit_bill_recipients(v_bill.unit_id);
    perform private.notify_users(
      v_estate_id,
      v_uids,
      'billing',
      'Tagihan iuran baru: ' || v_levy.name,
      'Nominal Rp ' || trim(to_char(v_levy.amount, '999G999G999')) || ' jatuh tempo ' || to_char(v_levy.due_date, 'DD/MM/YYYY') || '.',
      '/tagihan',
      jsonb_build_object('bill_id', v_bill.id, 'levy_id', v_levy.id),
      'normal',
      true
    );
  end loop;

  return coalesce(array_length(v_bill_ids, 1), 0);
end;
$$;
revoke execute on function public.publish_levy(uuid) from public, anon;
grant execute on function public.publish_levy(uuid) to authenticated;
