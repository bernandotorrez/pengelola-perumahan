-- Migration 20261226010100: the issue day may come after the due day (D48, revised).
-- Estates that open payment before the month starts (issue on the 26th, due on the 1st) need bills for the
-- NEXT month: when the issue day is later than the due day, the run issues the following month's bills, so
-- the due date is never before the day they are issued. Otherwise it still issues the month of the issue day.

alter table public.estate_settings drop constraint estate_settings_issue_day_before_due;

-- update_finance_settings as in 20261223010100, without the issue day <= due day check.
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

-- One estate on one local date: on its issue day, issues the bills of the month the issue day opens
-- (next month when the issue day is later than the due day). generate_monthly_bills is idempotent.
create or replace function private.run_auto_issue_for_estate(p_estate_id uuid, p_today date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.estate_settings;
  v_issue_day integer;
  v_due_day integer;
  v_period date;
begin
  select * into v_settings from public.estate_settings where estate_id = p_estate_id;
  -- No settings row behaves like the defaults (on, day 1, due day 10), as the job did before.
  if found and not v_settings.ipl_auto_issue then
    return 0;
  end if;
  v_issue_day := coalesce(v_settings.ipl_issue_day, 1);
  v_due_day := coalesce(v_settings.ipl_due_day, 10);
  if extract(day from p_today) <> v_issue_day then
    return 0;
  end if;
  v_period := date_trunc('month', p_today)::date;
  if v_issue_day > v_due_day then
    v_period := (v_period + interval '1 month')::date;
  end if;
  return public.generate_monthly_bills(p_estate_id, v_period);
end;
$$;
revoke all on function private.run_auto_issue_for_estate(uuid, date) from public, anon, authenticated;
