-- Migration 20261230010200: cash expenses follow the approval matrix (D52).
-- Whether an outflow waits for approval, and who may approve it at each level, now comes from
-- private.approval_chain(..., 'cash_expense', amount). Without a saved matrix that is the old rule (the saved
-- threshold, the Ketua RW), so nothing changes until the Super Admin edits it.

alter table public.cash_transactions add column approval_level smallint not null default 0;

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
  v_status public.cash_tx_status := 'posted';
  v_id uuid;
  v_first_role public.app_role;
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

  -- Whether an outflow needs approval, and from whom, comes from the approval matrix.
  if p_direction = 'out' then
    select c.approver_role into v_first_role
    from private.approval_chain(v_estate_id, 'cash_expense', p_amount) c
    where c.level = 1;
    if v_first_role is not null then
      v_status := 'pending_approval';
    end if;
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
    perform private.approval_notify_role(
      v_estate_id,
      v_first_role,
      'Pengeluaran Rp ' || replace(trim(to_char(p_amount, '999,999,999,999')), ',', '.') || ' perlu persetujuan',
      left(trim(p_description), 140),
      '/admin/kas/transaksi',
      jsonb_build_object('cash_transaction_id', v_id)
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
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_tx from public.cash_transactions where id = p_id for update;
  if v_tx.id is null or v_tx.estate_id <> v_estate_id then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_tx.status <> 'pending_approval' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  -- The matrix says who decides the next level: wrong role, the requester and a repeat approver are refused there.
  select * into v_next from private.approval_next_level(
    v_estate_id, 'cash_expense', v_tx.amount, v_tx.approval_level, v_tx.created_by, 'cash_transactions', p_id);

  perform private.approval_log(v_estate_id, 'cash_expense', 'cash_transactions', p_id, v_next.o_level, v_next.o_role, 'approved', p_note);

  if v_next.o_is_final then
    update public.cash_transactions
    set status = 'posted',
        approval_level = v_next.o_level,
        approved_by = v_uid,
        approved_at = now(),
        description = case
          when nullif(trim(coalesce(p_note, '')), '') is not null
            then left(v_tx.description || ' [Disetujui ' || case when v_next.o_role = 'ketua_rw' then 'RW' else replace(v_next.o_role::text, '_', ' ') end || ': ' || trim(p_note) || ']', 500)
          else v_tx.description
        end,
        updated_at = now()
    where id = p_id;
  else
    update public.cash_transactions set approval_level = v_next.o_level, updated_at = now() where id = p_id;
    perform private.approval_notify_role(
      v_estate_id,
      (select c.approver_role from private.approval_chain(v_estate_id, 'cash_expense', v_tx.amount) c where c.level = v_next.o_level + 1),
      'Pengeluaran Rp ' || replace(trim(to_char(v_tx.amount, '999,999,999,999')), ',', '.') || ' menunggu persetujuan tingkat ' || (v_next.o_level + 1),
      left(v_tx.description, 140),
      '/admin/kas/transaksi',
      jsonb_build_object('cash_transaction_id', p_id)
    );
  end if;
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
  v_next record;
begin
  if v_estate_id is null or v_uid is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not private.has_any_role(array['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']) then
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

  select * into v_next from private.approval_next_level(
    v_estate_id, 'cash_expense', v_tx.amount, v_tx.approval_level, v_tx.created_by, 'cash_transactions', p_id);
  perform private.approval_log(v_estate_id, 'cash_expense', 'cash_transactions', p_id, v_next.o_level, v_next.o_role, 'rejected', p_note);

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
