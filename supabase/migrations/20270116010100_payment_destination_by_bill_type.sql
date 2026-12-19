-- Migration 20270116010100: where a resident transfers depends on what the bill is for.
-- IPL can go to one account and incidental levies (iuran insidental) to another. The treasurer sets the
-- account per bill type in the finance settings, and may still override it for a single levy
-- (levies.cash_account_id already existed). The resolution order for a bill is:
--   levy bill:  the levy's own account -> the estate's levy account -> the estate's default account
--   other bill: the estate's account for that type (IPL only) -> the estate's default account
-- An account that is inactive or no longer a payment destination is skipped. Estates that configure nothing
-- keep paying to the default account exactly as before.
-- Copies the latest definitions of update_finance_settings (20270114010100) and submit_payment (20270114020100).

alter table public.estate_settings
  add column ipl_payment_cash_account_id uuid references public.cash_accounts(id),
  add column levy_payment_cash_account_id uuid references public.cash_accounts(id);
create index estate_settings_ipl_cash_idx on public.estate_settings (ipl_payment_cash_account_id);
create index estate_settings_levy_cash_idx on public.estate_settings (levy_payment_cash_account_id);

-- 1. The one place that decides the destination of a bill.
create or replace function private.bill_destination(p_bill_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(by_levy.id, by_type.id, by_default.id)
  from public.bills b
  join public.estate_settings s on s.estate_id = b.estate_id
  left join public.levies l on l.id = b.levy_id
  left join public.cash_accounts by_levy
    on by_levy.id = l.cash_account_id
   and by_levy.estate_id = b.estate_id and by_levy.is_active and by_levy.is_payment_destination
  left join public.cash_accounts by_type
    on by_type.id = case b.bill_type
         when 'ipl' then s.ipl_payment_cash_account_id
         when 'levy' then s.levy_payment_cash_account_id
       end
   and by_type.estate_id = b.estate_id and by_type.is_active and by_type.is_payment_destination
  left join public.cash_accounts by_default
    on by_default.id = s.default_payment_cash_account_id
   and by_default.estate_id = b.estate_id and by_default.is_active and by_default.is_payment_destination
  where b.id = p_bill_id
    and b.estate_id = private.estate_id();
$$;
revoke all on function private.bill_destination(uuid) from public, anon, authenticated;

-- 2. What the resident's payment page reads: each unpaid bill of the house and the account it is paid to.
create or replace function public.get_bill_destinations(p_unit_id uuid)
returns table (bill_id uuid, cash_account_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.estate_id() is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_unit_id is null or not (p_unit_id = any(private.my_unit_ids())) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  return query
  select b.id, private.bill_destination(b.id)
  from public.bills b
  where b.unit_id = p_unit_id
    and b.estate_id = private.estate_id()
    and b.status = 'unpaid';
end;
$$;
revoke execute on function public.get_bill_destinations(uuid) from public, anon;
grant execute on function public.get_bill_destinations(uuid) to authenticated;

-- 3. update_finance_settings: two new keys, ipl_payment_cash_account_id and levy_payment_cash_account_id.
create or replace function public.update_finance_settings(p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_due_day smallint;
  v_issue_day smallint;
  v_auto boolean;
  v_late_fee bigint;
  v_threshold bigint;
  v_default_acc uuid;
  v_ipl_acc uuid;
  v_levy_acc uuid;
  v_inst_enabled boolean;
  v_inst_min bigint;
  v_inst_max smallint;
begin
  if v_estate_id is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;

  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;

  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'common.invalid_input' using errcode = 'P0001';
  end if;

  if p_patch ? 'ipl_due_day' then
    v_due_day := (p_patch ->> 'ipl_due_day')::smallint;
    if v_due_day is null or v_due_day < 1 or v_due_day > 28 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'ipl_issue_day' then
    -- Check the JSON type first so "abc", 25.5 or 99999 give invalid_input instead of a cast error.
    if jsonb_typeof(p_patch -> 'ipl_issue_day') <> 'number'
       or (p_patch ->> 'ipl_issue_day')::numeric <> trunc((p_patch ->> 'ipl_issue_day')::numeric)
       or (p_patch ->> 'ipl_issue_day')::numeric not between 1 and 28 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_issue_day := (p_patch ->> 'ipl_issue_day')::smallint;
  end if;

  if p_patch ? 'ipl_auto_issue' then
    if jsonb_typeof(p_patch -> 'ipl_auto_issue') <> 'boolean' then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_auto := (p_patch ->> 'ipl_auto_issue')::boolean;
  end if;

  if p_patch ? 'installments_enabled' then
    if jsonb_typeof(p_patch -> 'installments_enabled') <> 'boolean' then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_inst_enabled := (p_patch ->> 'installments_enabled')::boolean;
  end if;

  if p_patch ? 'installment_min_amount' then
    if jsonb_typeof(p_patch -> 'installment_min_amount') <> 'number'
       or (p_patch ->> 'installment_min_amount')::numeric <> trunc((p_patch ->> 'installment_min_amount')::numeric)
       or (p_patch ->> 'installment_min_amount')::numeric not between 0 and 100000000 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_inst_min := (p_patch ->> 'installment_min_amount')::bigint;
  end if;

  if p_patch ? 'installment_max_count' then
    if jsonb_typeof(p_patch -> 'installment_max_count') <> 'number'
       or (p_patch ->> 'installment_max_count')::numeric <> trunc((p_patch ->> 'installment_max_count')::numeric)
       or (p_patch ->> 'installment_max_count')::numeric not between 2 and 12 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
    v_inst_max := (p_patch ->> 'installment_max_count')::smallint;
  end if;

  if p_patch ? 'late_fee_amount' then
    v_late_fee := (p_patch ->> 'late_fee_amount')::bigint;
    if v_late_fee is null or v_late_fee < 0 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'expense_approval_threshold' then
    v_threshold := (p_patch ->> 'expense_approval_threshold')::bigint;
    if v_threshold is null or v_threshold < 0 then
      raise exception 'common.invalid_input' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'default_payment_cash_account_id' and nullif(p_patch ->> 'default_payment_cash_account_id', '') is not null then
    v_default_acc := (p_patch ->> 'default_payment_cash_account_id')::uuid;
    if not exists (
      select 1 from public.cash_accounts ca
      where ca.id = v_default_acc
        and ca.estate_id = v_estate_id
        and ca.is_active = true
    ) then
      raise exception 'common.not_found' using errcode = 'P0001';
    end if;
  end if;

  -- A destination per bill type must be an active account residents may transfer to.
  if p_patch ? 'ipl_payment_cash_account_id' and nullif(p_patch ->> 'ipl_payment_cash_account_id', '') is not null then
    v_ipl_acc := (p_patch ->> 'ipl_payment_cash_account_id')::uuid;
    if not exists (
      select 1 from public.cash_accounts ca
      where ca.id = v_ipl_acc and ca.estate_id = v_estate_id and ca.is_active = true and ca.is_payment_destination = true
    ) then
      raise exception 'common.not_found' using errcode = 'P0001';
    end if;
  end if;

  if p_patch ? 'levy_payment_cash_account_id' and nullif(p_patch ->> 'levy_payment_cash_account_id', '') is not null then
    v_levy_acc := (p_patch ->> 'levy_payment_cash_account_id')::uuid;
    if not exists (
      select 1 from public.cash_accounts ca
      where ca.id = v_levy_acc and ca.estate_id = v_estate_id and ca.is_active = true and ca.is_payment_destination = true
    ) then
      raise exception 'common.not_found' using errcode = 'P0001';
    end if;
  end if;

  update public.estate_settings
  set ipl_due_day = coalesce(v_due_day, ipl_due_day),
      ipl_issue_day = coalesce(v_issue_day, ipl_issue_day),
      ipl_auto_issue = coalesce(v_auto, ipl_auto_issue),
      installments_enabled = coalesce(v_inst_enabled, installments_enabled),
      installment_min_amount = coalesce(v_inst_min, installment_min_amount),
      installment_max_count = coalesce(v_inst_max, installment_max_count),
      unique_code_enabled = coalesce((p_patch ->> 'unique_code_enabled')::boolean, unique_code_enabled),
      late_fee_enabled = coalesce((p_patch ->> 'late_fee_enabled')::boolean, late_fee_enabled),
      late_fee_amount = coalesce(v_late_fee, late_fee_amount),
      expense_approval_threshold = coalesce(v_threshold, expense_approval_threshold),
      default_payment_cash_account_id = case
        when p_patch ? 'default_payment_cash_account_id'
          then nullif(p_patch ->> 'default_payment_cash_account_id', '')::uuid
        else default_payment_cash_account_id
      end,
      ipl_payment_cash_account_id = case
        when p_patch ? 'ipl_payment_cash_account_id'
          then nullif(p_patch ->> 'ipl_payment_cash_account_id', '')::uuid
        else ipl_payment_cash_account_id
      end,
      levy_payment_cash_account_id = case
        when p_patch ? 'levy_payment_cash_account_id'
          then nullif(p_patch ->> 'levy_payment_cash_account_id', '')::uuid
        else levy_payment_cash_account_id
      end,
      updated_at = now()
  where estate_id = v_estate_id;
end;
$$;
revoke execute on function public.update_finance_settings(jsonb) from public, anon;
grant execute on function public.update_finance_settings(jsonb) to authenticated;

-- 4. submit_payment: the account must match where every selected bill is paid to.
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

  -- Without an explicit account the first bill decides where the transfer goes.
  v_cash_acc_id := coalesce(p_cash_account_id, private.bill_destination(p_bill_ids[1]));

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

  -- One transfer goes to one account, so every bill must belong to the account chosen. Bills without any
  -- configured destination (null) keep the old behaviour and accept whatever valid account was chosen.
  if exists (
    select 1 from unnest(p_bill_ids) as bid
    where private.bill_destination(bid) is not null
      and private.bill_destination(bid) <> v_cash_acc_id
  ) then
    raise exception 'billing.destination_mismatch' using errcode = 'P0001';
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

-- 5. A levy's own account is read back by the levy form. The return type grows by one column, so it is recreated.
drop function public.list_admin_levies();

create function public.list_admin_levies()
returns table (
  id uuid, name text, description text, amount bigint, due_date date, audience_rt_ids uuid[],
  status public.publish_status, approval_level integer, approvers text[], cash_account_id uuid
)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.name, l.description, l.amount, l.due_date, l.audience_rt_ids, l.status,
         coalesce(r.level_done + 1, 0),
         case when r.id is null then '{}'::text[] else array(
           -- Prefer a person's custom title when both it and the underlying role qualify.
           select candidate.label
           from (
             select distinct on (p.id) p.full_name || ' (' ||
               coalesce(er.name, private.role_display(l.estate_id, c.approver_role)) || ')' as label
             from private.approval_chain(l.estate_id, r.subject, r.amount) c
             left join public.estate_roles er
               on er.estate_id = l.estate_id and er.id = c.approver_estate_role_id
             join lateral (
               select ur.user_id from public.user_roles ur
               where ur.estate_id = l.estate_id and ur.role = c.approver_role and ur.revoked_at is null
               union all
               select a.user_id from public.estate_role_assignments a
               where a.estate_id = l.estate_id and a.estate_role_id = c.approver_estate_role_id
             ) holder on true
             join public.profiles p on p.estate_id = l.estate_id and p.id = holder.user_id
             where c.level = r.level_done + 1 and p.anonymized_at is null
               and p.id <> r.requested_by
               and not exists (
                 select 1 from public.approval_steps s
                 where s.estate_id = l.estate_id and s.ref_table = 'levies' and s.ref_id = l.id
                   and s.decision = 'approved' and s.decided_by = p.id
               )
             order by p.id, er.name nulls last
           ) candidate
           order by candidate.label
         ) end,
         l.cash_account_id
  from public.levies l
  left join public.approval_requests r
    on r.estate_id = l.estate_id and r.ref_table = 'levies' and r.ref_id = l.id
    and r.subject = 'levy_publish' and r.status = 'pending'
  where l.estate_id = (select private.estate_id()) and (select private.is_board())
    and l.status <> 'archived'
  order by l.created_at desc, l.id
$$;

revoke execute on function public.list_admin_levies() from public, anon;
grant execute on function public.list_admin_levies() to authenticated;

-- 6. A levy may only point at an account of its own estate.
create or replace function private.levy_account_same_estate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cash_account_id is not null and not exists (
    select 1 from public.cash_accounts a where a.id = new.cash_account_id and a.estate_id = new.estate_id
  ) then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.levy_account_same_estate() from public, anon, authenticated;

create trigger levy_account_same_estate
  before insert or update of cash_account_id on public.levies
  for each row execute function private.levy_account_same_estate();
