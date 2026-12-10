-- Migration 002900: Cash book transactions, expense threshold approval, void & inter-account transfers + cash-tx bucket policy (docs/01 BR02.4/BR02.6, 05 §6, 07 §2.2, T1.21)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  20971520,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy cash_tx_docs_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and (storage.foldername(name))[2] = 'cash-tx'
    and (select private.is_board())
  );

create policy cash_tx_docs_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1]::uuid = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_any_role(array['bendahara','sekretaris','super_admin']))
  );

create or replace function public.record_cash_transaction(
  p_cash_account_id uuid,
  p_category_id uuid,
  p_direction public.cash_direction,
  p_amount bigint,
  p_trx_date date,
  p_description text,
  p_attachment_paths text[] default '{}',
  p_vendor_id uuid default null,
  p_ticket_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_threshold bigint;
  v_status public.cash_tx_status := 'posted';
  v_id uuid;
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

  if p_cash_account_id is null or p_category_id is null or p_direction is null
     or p_amount is null or p_amount <= 0 or p_trx_date is null
     or nullif(trim(coalesce(p_description, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.cash_accounts ca
    where ca.id = p_cash_account_id
      and ca.estate_id = v_estate_id
      and ca.is_active = true
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if not exists (
    select 1 from public.cash_categories cc
    where cc.id = p_category_id
      and cc.estate_id = v_estate_id
      and cc.direction = p_direction
      and cc.is_active = true
  ) then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select expense_approval_threshold into v_threshold
  from public.estate_settings
  where estate_id = v_estate_id;

  if p_direction = 'out' and p_amount >= coalesce(v_threshold, 2000000) then
    v_status := 'pending_approval';
  end if;

  insert into public.cash_transactions (
    estate_id, cash_account_id, category_id, direction, amount, trx_date,
    description, attachment_paths, vendor_id, maintenance_ticket_id,
    status, is_reclassification, created_by
  ) values (
    v_estate_id, p_cash_account_id, p_category_id, p_direction, p_amount, p_trx_date,
    left(trim(p_description), 500), coalesce(p_attachment_paths, '{}'), p_vendor_id, p_ticket_id,
    v_status, false, v_uid
  ) returning id into v_id;

  if v_status = 'pending_approval' then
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
      'Pengeluaran Rp ' || trim(to_char(p_amount, '999G999G999')) || ' perlu persetujuan',
      left(trim(p_description), 140),
      '/admin/kas/transaksi',
      jsonb_build_object('cash_transaction_id', v_id),
      'normal',
      true
    );
  end if;

  return v_id;
end;
$$;
revoke execute on function public.record_cash_transaction(uuid, uuid, public.cash_direction, bigint, date, text, text[], uuid, uuid) from public, anon;
grant execute on function public.record_cash_transaction(uuid, uuid, public.cash_direction, bigint, date, text, text[], uuid, uuid) to authenticated;

create or replace function public.approve_cash_transaction(
  p_id uuid,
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
  v_tx public.cash_transactions;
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

  select * into v_tx from public.cash_transactions where id = p_id for update;
  if v_tx.id is null or v_tx.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_tx.status <> 'pending_approval' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if v_tx.created_by is not null and v_tx.created_by = v_uid then
    raise exception 'billing.self_review_forbidden' using errcode = 'P0001';
  end if;

  update public.cash_transactions
  set status = 'posted',
      approved_by = v_uid,
      approved_at = now(),
      description = case
        when nullif(trim(coalesce(p_note, '')), '') is not null
          then left(v_tx.description || ' [Disetujui RW: ' || trim(p_note) || ']', 500)
        else v_tx.description
      end,
      updated_at = now()
  where id = p_id;
end;
$$;
revoke execute on function public.approve_cash_transaction(uuid, text) from public, anon;
grant execute on function public.approve_cash_transaction(uuid, text) to authenticated;

create or replace function public.reject_cash_transaction(
  p_id uuid,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_uid uuid := auth.uid();
  v_tx public.cash_transactions;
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

  if nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_tx from public.cash_transactions where id = p_id for update;
  if v_tx.id is null or v_tx.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_tx.status <> 'pending_approval' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if v_tx.created_by is not null and v_tx.created_by = v_uid then
    raise exception 'billing.self_review_forbidden' using errcode = 'P0001';
  end if;

  update public.cash_transactions
  set status = 'rejected',
      void_reason = trim(p_note),
      voided_by = v_uid,
      voided_at = now(),
      updated_at = now()
  where id = p_id;
end;
$$;
revoke execute on function public.reject_cash_transaction(uuid, text) from public, anon;
grant execute on function public.reject_cash_transaction(uuid, text) to authenticated;

create or replace function public.void_cash_transaction(
  p_id uuid,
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
  v_tx public.cash_transactions;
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

  select * into v_tx from public.cash_transactions where id = p_id for update;
  if v_tx.id is null or v_tx.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_tx.payment_id is not null then
    raise exception 'finance.use_void_receipt' using errcode = 'P0001';
  end if;

  if v_tx.status not in ('posted', 'pending_approval') then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- closed_period_guard trigger enforces closed periods
  update public.cash_transactions
  set status = 'void',
      void_reason = trim(p_reason),
      voided_by = v_uid,
      voided_at = now(),
      updated_at = now()
  where id = p_id;
end;
$$;
revoke execute on function public.void_cash_transaction(uuid, text) from public, anon;
grant execute on function public.void_cash_transaction(uuid, text) to authenticated;

create or replace function public.transfer_between_cash_accounts(
  p_from uuid,
  p_to uuid,
  p_amount bigint,
  p_date date,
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
  v_from public.cash_accounts;
  v_to public.cash_accounts;
  v_cat_out uuid;
  v_cat_in uuid;
  v_desc text;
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

  if p_from is null or p_to is null or p_from = p_to or p_amount is null or p_amount <= 0 or p_date is null then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  select * into v_from from public.cash_accounts where id = p_from;
  select * into v_to from public.cash_accounts where id = p_to;
  if v_from.id is null or v_to.id is null
     or v_from.estate_id <> v_estate_id or v_to.estate_id <> v_estate_id
     or not v_from.is_active or not v_to.is_active then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  select id into v_cat_out from public.cash_categories where estate_id = v_estate_id and code = 'transfer_out';
  select id into v_cat_in from public.cash_categories where estate_id = v_estate_id and code = 'transfer_in';

  v_desc := 'Transfer ' || v_from.name || ' -> ' || v_to.name
    || coalesce(': ' || nullif(trim(coalesce(p_note, '')), ''), '');

  insert into public.cash_transactions (
    estate_id, cash_account_id, category_id, direction, amount, trx_date,
    description, status, is_reclassification, created_by
  ) values
    (v_estate_id, p_from, v_cat_out, 'out', p_amount, p_date, left(v_desc, 500), 'posted', false, v_uid),
    (v_estate_id, p_to, v_cat_in, 'in', p_amount, p_date, left(v_desc, 500), 'posted', false, v_uid);
end;
$$;
revoke execute on function public.transfer_between_cash_accounts(uuid, uuid, bigint, date, text) from public, anon;
grant execute on function public.transfer_between_cash_accounts(uuid, uuid, bigint, date, text) to authenticated;
