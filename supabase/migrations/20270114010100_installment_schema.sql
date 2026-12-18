-- Migration 20270114010100: schema for paying an IPL bill in installments (D60,
-- docs/superpowers/plans/2027-01-10-cicilan-ipl.md, T1.34).
-- Adds bills.paid_amount, bill_installment_plans and three estate settings. Nothing here changes how a bill is
-- paid yet: the payment functions arrive in T1.34, and installments stay off until an estate turns them on.

-- 1. bills.paid_amount: the sum of approved allocations for the bill. "Settled" means paid_amount = amount;
-- a partly paid bill keeps status 'unpaid', so every existing filter on status keeps working.
alter table public.bills
  add column paid_amount bigint not null default 0;

-- The backfill must not write one audit row per bill or move updated_at.
alter table public.bills disable trigger audit;
alter table public.bills disable trigger set_updated_at;
update public.bills set paid_amount = amount where status = 'paid';
alter table public.bills enable trigger audit;
alter table public.bills enable trigger set_updated_at;

alter table public.bills
  add constraint bills_paid_amount_range check (paid_amount between 0 and amount),
  add constraint bills_paid_means_settled check (status <> 'paid' or paid_amount = amount);

-- Until the payment functions maintain paid_amount themselves (T1.34), keep it in step with the status they set:
-- a bill inserted or marked paid is settled, reopening a paid bill (void) clears it. A statement that sets
-- paid_amount itself is left alone, so the new functions can write exact figures.
create or replace function private.bills_paid_amount_sync()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'paid' and new.paid_amount = 0 then
      new.paid_amount := new.amount;
    end if;
  elsif new.paid_amount is not distinct from old.paid_amount then
    if new.status = 'paid' and old.status is distinct from 'paid' then
      new.paid_amount := new.amount;
    elsif old.status = 'paid' and new.status in ('unpaid', 'pending_verification') then
      new.paid_amount := 0;
    end if;
  end if;
  return new;
end;
$$;

create trigger bills_paid_amount_sync before insert or update of status on public.bills
  for each row execute function private.bills_paid_amount_sync();

-- 2. Installment plans: one active plan per bill. The plan only records how the resident chose to pay
-- ('flexible' = any amount, any number of times; 'fixed' = N equal parts). The balance lives on the bill.
create table public.bill_installment_plans (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_id uuid not null references public.bills(id),
  unit_id uuid not null references public.units(id),
  mode text not null check (mode in ('flexible', 'fixed')),
  installment_count smallint check (installment_count between 2 and 12),
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  cancelled_reason text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((mode = 'fixed') = (installment_count is not null)),
  check (status <> 'cancelled' or cancelled_reason is not null)
);
create unique index bill_installment_plans_active_uidx on public.bill_installment_plans (bill_id) where status = 'active';
create index bill_installment_plans_estate_status_idx on public.bill_installment_plans (estate_id, status);
create index bill_installment_plans_unit_idx on public.bill_installment_plans (unit_id);
create index bill_installment_plans_created_by_idx on public.bill_installment_plans (created_by);

alter table public.bill_installment_plans enable row level security;
alter table public.bill_installment_plans force row level security;
revoke all on table public.bill_installment_plans from anon, authenticated;
grant select on table public.bill_installment_plans to authenticated;

-- Same visibility as the bill itself (the bills policy applies inside the subquery). No write policy: the
-- installment functions (security definer) are the only writers.
create policy bill_installment_plans_select on public.bill_installment_plans
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and exists (select 1 from public.bills b where b.id = bill_id)
  );

create trigger set_updated_at before update on public.bill_installment_plans
  for each row execute function private.set_updated_at();
create trigger prevent_delete before delete on public.bill_installment_plans
  for each row execute function private.prevent_delete();
create trigger audit after insert or update on public.bill_installment_plans
  for each row execute function private.audit_row();

-- 3. Estate settings. Off by default, so existing estates behave exactly as before.
alter table public.estate_settings
  add column installments_enabled boolean not null default false,
  add column installment_min_amount bigint not null default 10000 check (installment_min_amount >= 0),
  add column installment_max_count smallint not null default 12 check (installment_max_count between 2 and 12);

-- update_finance_settings as in 20261226010100, plus the three installment keys.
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
