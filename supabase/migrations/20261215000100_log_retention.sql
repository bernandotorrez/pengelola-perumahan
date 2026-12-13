-- Retention for the append-only logs (docs/05 §9: audit_logs and the export log are kept 5 years) and
-- the missing 'attendance_excel' export kind.

create or replace function public.log_data_export(p_kind text, p_row_count integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate uuid := private.estate_id();
begin
  if auth.uid() is null or v_estate is null then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  -- Only accounts that can export (board roles) may write to the log; this also keeps the table from
  -- being filled by ordinary residents.
  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = auth.uid() and ur.estate_id = v_estate and ur.revoked_at is null
      and ur.role in ('super_admin', 'ketua_rw', 'ketua_rt', 'bendahara', 'sekretaris', 'koordinator_security')
  ) then
    raise exception 'common.forbidden' using errcode = '42501';
  end if;
  if p_kind is null or p_kind <> all (array[
    'residents_excel', 'finance_excel', 'finance_pdf', 'compliance_excel', 'compliance_pdf', 'attendance_excel'
  ]) then
    raise exception 'export_log.invalid_kind' using errcode = 'P0001';
  end if;
  if p_row_count is null or p_row_count < 0 or p_row_count > 1000000 then
    raise exception 'export_log.invalid_count' using errcode = 'P0001';
  end if;
  insert into public.data_export_logs (estate_id, actor_id, kind, row_count)
  values (v_estate, auth.uid(), p_kind, p_row_count);
end;
$$;

create or replace function private.purge_old_logs(p_at timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_audit integer;
  v_exports integer;
begin
  insert into public.job_runs (job_name, status) values ('log_retention', 'running')
  returning id into v_run_id;

  -- Both tables reject DELETE through a trigger so nobody can erase history by accident.
  -- This job is the only sanctioned path, so the triggers are switched off inside this transaction.
  alter table public.audit_logs disable trigger audit_logs_prevent_delete;
  alter table public.audit_logs disable trigger prevent_delete;
  alter table public.data_export_logs disable trigger data_export_logs_prevent_delete;

  delete from public.audit_logs where created_at < p_at - interval '5 years';
  get diagnostics v_audit = row_count;
  delete from public.data_export_logs where created_at < p_at - interval '5 years';
  get diagnostics v_exports = row_count;

  alter table public.audit_logs enable trigger audit_logs_prevent_delete;
  alter table public.audit_logs enable trigger prevent_delete;
  alter table public.data_export_logs enable trigger data_export_logs_prevent_delete;

  update public.job_runs
  set finished_at = now(), status = 'success', rows_affected = v_audit + v_exports
  where id = v_run_id;
  return v_audit + v_exports;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;

revoke all on function private.purge_old_logs(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('log_retention', '20 19 1 * *', 'select private.purge_old_logs()');
  end if;
end;
$$;
