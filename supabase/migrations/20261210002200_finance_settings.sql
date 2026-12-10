-- Migration 002200: Treasurer finance settings RPC (docs/05 §4, 07 §2.2, T1.14)

create or replace function public.update_finance_settings(p_patch jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_id uuid := private.estate_id();
  v_due_day smallint;
  v_late_fee bigint;
  v_threshold bigint;
  v_default_acc uuid;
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
