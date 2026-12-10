-- Migration 002500: payment-proofs private bucket, storage RLS, and idempotent submit_payment RPC (docs/05 §6, 07 §2.2, T1.17)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy proofs_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and (
      owner_id = (select auth.uid())::text
      or exists (
        select 1 from public.payments p
        where p.id = (storage.foldername(name))[3]::uuid
      )
    )
  );

create policy proofs_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and (storage.foldername(name))[2]::uuid = any((select private.my_unit_ids())::uuid[])
    and (storage.foldername(name))[3] is not null
  );

create or replace function public.submit_payment(
  p_payment_id uuid,
  p_unit_id uuid,
  p_bill_ids uuid[],
  p_amount bigint,
  p_transfer_date date,
  p_sender_bank text default null,
  p_proof_paths text[] default '{}',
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
  v_existing public.payments;
  v_unit public.units;
  v_cash_acc_id uuid;
  v_locked_count integer;
  v_invalid_count integer;
  v_prefix text;
  v_path text;
  v_bend_uids uuid[];
  v_bill record;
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

  insert into public.payments (
    id, estate_id, unit_id, rt_id, submitted_by, method, amount,
    transfer_date, sender_bank, proof_paths, cash_account_id, status
  ) values (
    p_payment_id, v_estate_id, p_unit_id, v_unit.rt_id, v_uid, 'transfer', p_amount,
    p_transfer_date, nullif(trim(coalesce(p_sender_bank, '')), ''), p_proof_paths, v_cash_acc_id, 'pending'
  );

  for v_bill in
    select id, amount
    from public.bills
    where id = any(p_bill_ids)
  loop
    insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
    values (v_estate_id, p_payment_id, v_bill.id, v_bill.amount);
  end loop;

  update public.bills
  set status = 'pending_verification',
      updated_at = now()
  where id = any(p_bill_ids);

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
    'Rumah ' || v_unit.label || ' mengirim bukti transfer Rp ' || trim(to_char(p_amount, '999G999G999')) || '.',
    '/admin/tagihan/verifikasi',
    jsonb_build_object('payment_id', p_payment_id, 'unit_id', p_unit_id),
    'normal',
    true
  );

  return p_payment_id;
end;
$$;
revoke execute on function public.submit_payment(uuid, uuid, uuid[], bigint, date, text, text[], uuid) from public, anon;
grant execute on function public.submit_payment(uuid, uuid, uuid[], bigint, date, text, text[], uuid) to authenticated;
