-- Migration 20270119010100: which bill types a cash / bank account is used for (replaces the settings mapping of D66).
-- Each account carries two flags, for_ipl and for_levy (default both true, so nothing changes until the treasurer
-- narrows an account). The resident payment page offers the accounts flagged for the type of the selected bills,
-- the preferred (default) account first, and the server only accepts an account every selected bill allows:
--   * IPL only to accounts flagged IPL, incidental levies only to accounts flagged levy;
--   * IPL and a levy in one transfer only when some account is flagged for both, otherwise they are paid apart;
--   * a levy that names its own account (levies.cash_account_id) is paid to that account alone;
--   * if no account is flagged for a type, every active transfer destination is accepted, so nobody is blocked.
-- Replaces estate_settings.ipl_payment_cash_account_id / levy_payment_cash_account_id (added in 20270116010100).
-- Recreates update_finance_settings, submit_payment and delete_cash_account without those columns.

alter table public.cash_accounts
  add column for_ipl boolean not null default true,
  add column for_levy boolean not null default true,
  add constraint cash_accounts_bill_type_check check (for_ipl or for_levy);

-- Carry over a mapping an estate may already have set: an account that was the IPL one stops taking levies, and
-- the levy one stops taking IPL, unless it was both.
update public.cash_accounts a set for_levy = false
where exists (
  select 1 from public.estate_settings s
  where s.ipl_payment_cash_account_id = a.id and s.levy_payment_cash_account_id is not null
    and s.levy_payment_cash_account_id <> a.id
);
update public.cash_accounts a set for_ipl = false
where exists (
  select 1 from public.estate_settings s
  where s.levy_payment_cash_account_id = a.id and s.ipl_payment_cash_account_id is not null
    and s.ipl_payment_cash_account_id <> a.id
);

-- 1. Accounts a bill may be paid to, preferred first (rank 0 is the estate's default account).
drop function public.get_bill_destinations(uuid);
drop function private.bill_destination(uuid);

create function private.bill_destinations(p_bill_id uuid)
returns table (cash_account_id uuid, rank integer)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (
    select b.id, b.estate_id, b.bill_type, l.cash_account_id as levy_account, s.default_payment_cash_account_id as default_account
    from public.bills b
    join public.estate_settings s on s.estate_id = b.estate_id
    left join public.levies l on l.id = b.levy_id
    where b.id = p_bill_id and b.estate_id = private.estate_id()
  ),
  usable as (
    select a.id, a.name, a.for_ipl, a.for_levy, b.bill_type, b.levy_account, b.default_account
    from b
    join public.cash_accounts a on a.estate_id = b.estate_id and a.is_active and a.is_payment_destination
  ),
  matched as (
    select u.id, u.name, u.default_account from usable u
    where case
            when u.levy_account is not null and exists (select 1 from usable x where x.id = u.levy_account) then u.id = u.levy_account
            when u.bill_type = 'ipl' then u.for_ipl
            when u.bill_type = 'levy' then u.for_levy
            else true
          end
  ),
  chosen as (
    -- Nothing flagged for this type: accept every destination rather than blocking the payment.
    select m.id, m.name, m.default_account from matched m
    union all
    select u.id, u.name, u.default_account from usable u where not exists (select 1 from matched)
  )
  select c.id, case when c.id = c.default_account then 0 else 1 end
  from chosen c
  order by 2, c.name, c.id;
$$;
revoke all on function private.bill_destinations(uuid) from public, anon, authenticated;

-- 2. The accounts every one of the bills accepts, preferred first.
create function private.common_bill_destinations(p_bill_ids uuid[])
returns table (cash_account_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select d.cash_account_id
  from (select distinct bid from unnest(p_bill_ids) as bid) ids
  cross join lateral private.bill_destinations(ids.bid) d
  group by d.cash_account_id
  having count(*) = (select count(distinct bid) from unnest(p_bill_ids) as bid)
  order by min(d.rank), d.cash_account_id;
$$;
revoke all on function private.common_bill_destinations(uuid[]) from public, anon, authenticated;

-- 3. What the resident's payment page reads: each unpaid bill of the house and every account it may be paid to.
create function public.get_bill_destinations(p_unit_id uuid)
returns table (bill_id uuid, cash_account_id uuid, is_preferred boolean)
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
  select b.id, d.cash_account_id, d.rank = 0
  from public.bills b
  cross join lateral private.bill_destinations(b.id) d
  where b.unit_id = p_unit_id
    and b.estate_id = private.estate_id()
    and b.status = 'unpaid'
  order by b.id, d.rank, d.cash_account_id;
end;
$$;
revoke execute on function public.get_bill_destinations(uuid) from public, anon;
grant execute on function public.get_bill_destinations(uuid) to authenticated;

-- 4. update_finance_settings without the per-type keys.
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
      updated_at = now()
  where estate_id = v_estate_id;
end;
$$;
revoke execute on function public.update_finance_settings(jsonb) from public, anon;
grant execute on function public.update_finance_settings(jsonb) to authenticated;


-- 5. submit_payment: the account must be one every selected bill accepts.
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

  -- An explicit account must be a valid destination; without one it is derived from the bills below.
  v_cash_acc_id := p_cash_account_id;

  if v_cash_acc_id is not null and not exists (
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

  -- One transfer goes to one account, so the account must be one every selected bill accepts. Bills of IPL and
  -- of incidental levies can be paid together only when some account is flagged for both (or neither bill type
  -- is restricted). Without an explicit account the preferred common account is used.
  if v_cash_acc_id is null then
    select c.cash_account_id into v_cash_acc_id from private.common_bill_destinations(p_bill_ids) c limit 1;
    if v_cash_acc_id is null then
      raise exception 'billing.destination_mismatch' using errcode = 'P0001';
    end if;
  elsif not exists (
    select 1 from private.common_bill_destinations(p_bill_ids) c where c.cash_account_id = v_cash_acc_id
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


-- 6. delete_cash_account no longer looks at the removed settings columns.
create or replace function public.delete_cash_account(p_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_acc public.cash_accounts;
begin
  if v_estate_id is null or auth.uid() is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if not private.aal2() then
    raise exception 'auth.mfa_required' using errcode = '42501';
  end if;
  if not (private.has_role_fresh('bendahara') or private.has_role_fresh('super_admin')) then
    raise exception 'finance.insufficient_permission' using errcode = '42501';
  end if;

  select * into v_acc from public.cash_accounts
  where id = p_account_id and estate_id = v_estate_id
  for update;
  if v_acc.id is null then
    raise exception 'common.not_found' using errcode = 'P0001';
  end if;

  if v_acc.opening_balance <> 0 then
    raise exception 'finance.account_has_balance' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cash_transactions t where t.cash_account_id = p_account_id) then
    raise exception 'finance.account_has_transactions' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments p where p.cash_account_id = p_account_id)
     or exists (select 1 from public.levies l where l.cash_account_id = p_account_id)
     or exists (
       select 1 from public.estate_settings s
       where s.default_payment_cash_account_id = p_account_id
     ) then
    raise exception 'finance.account_in_use' using errcode = 'P0001';
  end if;

  delete from public.cash_accounts where id = p_account_id and estate_id = v_estate_id;

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data)
  values (v_estate_id, auth.uid(), 'rpc:delete_cash_account', 'cash_accounts', p_account_id,
          jsonb_build_object('name', v_acc.name, 'type', v_acc.type));
end;
$$;

alter table public.estate_settings
  drop column ipl_payment_cash_account_id,
  drop column levy_payment_cash_account_id;
