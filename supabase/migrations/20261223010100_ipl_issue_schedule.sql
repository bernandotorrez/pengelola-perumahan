-- Migration 20261223010100: automatic IPL bill issue on a chosen day of the month
-- (docs/superpowers/specs/2026-12-22-jadwal-terbit-ipl-design.md)

alter table public.estate_settings
  add column ipl_issue_day smallint not null default 1 check (ipl_issue_day between 1 and 28),
  add column ipl_auto_issue boolean not null default true,
  -- A bill may not be issued after it is due. The RPC checks this first (readable error); the constraint also
  -- covers a direct table update by super_admin.
  add constraint estate_settings_issue_day_before_due check (not ipl_auto_issue or ipl_issue_day <= ipl_due_day);

-- Same function as in 20261210002200_finance_settings.sql, plus the two schedule keys. A bill may not be
-- issued after it is due, so while automatic issuing is on the issue day must not pass the due day; the check
-- uses the values the settings will have after this patch.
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
  v_current public.estate_settings;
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

  select * into v_current from public.estate_settings where estate_id = v_estate_id for update;

  if coalesce(v_auto, v_current.ipl_auto_issue)
     and coalesce(v_issue_day, v_current.ipl_issue_day) > coalesce(v_due_day, v_current.ipl_due_day) then
    raise exception 'finance.issue_day_after_due_day' using errcode = 'P0001';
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

-- One estate on one local date: issues the bills of that month when it is the estate's issue day.
-- generate_monthly_bills is idempotent, so a second call on the same day issues nothing more.
create or replace function private.run_auto_issue_for_estate(p_estate_id uuid, p_today date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.estate_settings;
begin
  select * into v_settings from public.estate_settings where estate_id = p_estate_id;
  -- No settings row behaves like the defaults (on, day 1), as the job did before this migration.
  if found and not v_settings.ipl_auto_issue then
    return 0;
  end if;
  if extract(day from p_today) <> coalesce(v_settings.ipl_issue_day, 1) then
    return 0;
  end if;
  return public.generate_monthly_bills(p_estate_id, date_trunc('month', p_today)::date);
end;
$$;
revoke all on function private.run_auto_issue_for_estate(uuid, date) from public, anon, authenticated;

-- Same job as in 20261216010300_cron_estate_isolation.sql; "day = 1" became the estate's own issue day.
create or replace function private.cron_generate_monthly_bills()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_est record;
  v_local_today date;
  v_total integer := 0;
  v_failed integer := 0;
begin
  insert into public.job_runs (job_name, status)
  values ('generate_monthly_bills', 'running')
  returning id into v_run_id;

  for v_est in select e.id, e.timezone from public.estates e where e.is_active order by e.id loop
    begin
      v_local_today := (now() at time zone v_est.timezone)::date;
      v_total := v_total + private.run_auto_issue_for_estate(v_est.id, v_local_today);
    exception when others then
      v_failed := v_failed + 1;
      perform private.log_estate_job_failure('generate_monthly_bills', v_est.id, sqlerrm);
    end;
  end loop;

  update public.job_runs
  set finished_at = now(),
      status = case when v_failed = 0 then 'success' else 'failed' end,
      rows_affected = v_total,
      error = case when v_failed > 0 then v_failed || ' estate(s) failed; see job_runs rows with estate_id' end
  where id = v_run_id;

  return v_total;
end;
$$;
