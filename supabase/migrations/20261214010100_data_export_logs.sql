-- Migration 20261214010100: bulk data export log + "bulk_export" anomaly rule (T4.06)
-- docs/05-security.md §10. Exports are built in the browser, so the client reports each download through
-- public.log_data_export(); the rule below flags one actor exporting too much in one day.

create table public.data_export_logs (
  id bigint generated always as identity primary key,
  estate_id uuid not null references public.estates(id),
  actor_id uuid not null references auth.users(id),
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),
  row_count integer not null check (row_count between 0 and 1000000),
  created_at timestamptz not null default now()
);
create index data_export_logs_estate_time_idx on public.data_export_logs (estate_id, created_at desc);
create index data_export_logs_actor_time_idx on public.data_export_logs (actor_id, created_at desc);

alter table public.data_export_logs enable row level security;
alter table public.data_export_logs force row level security;
revoke all on table public.data_export_logs from anon, authenticated;
grant select on table public.data_export_logs to authenticated;

-- Read: super_admin of the same estate with MFA. There is no insert/update/delete policy and no grant:
-- rows only ever come from public.log_data_export() (security definer).
create policy data_export_logs_select on public.data_export_logs
  for select to authenticated
  using (
    estate_id = (select private.estate_id())
    and (select private.aal2())
    and (select private.has_role_fresh('super_admin'))
  );

create trigger data_export_logs_prevent_delete
  before delete or update on public.data_export_logs
  for each row execute function private.prevent_delete();

create function public.log_data_export(p_kind text, p_row_count integer)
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
    'residents_excel', 'finance_excel', 'finance_pdf', 'compliance_excel', 'compliance_pdf'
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
revoke all on function public.log_data_export(text, integer) from public, anon;
grant execute on function public.log_data_export(text, integer) to authenticated;

-- Notification wording per alert kind, shared by the cron body (extended again by later migrations).
create or replace function private.security_alert_label(p_kind text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_kind
    when 'reveal_burst' then 'Pembukaan NIK/No. KK berulang'
    when 'reveal_failed' then 'Pembukaan NIK/No. KK gagal berulang'
    when 'void_burst' then 'Pembatalan transaksi kas berulang'
    when 'self_approved_payment' then 'Pembayaran disetujui oleh pengunggahnya sendiri'
    when 'bulk_export' then 'Ekspor data massal'
    else 'Pembatalan alarm darurat berulang'
  end
$$;
revoke execute on function private.security_alert_label(text) from public, anon, authenticated;

create or replace function private.run_security_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_estate record;
  v_alert record;
  v_new_uids uuid[];
  v_sent integer := 0;
begin
  insert into public.job_runs (job_name, status) values ('security_alerts', 'running') returning id into v_run_id;

  for v_estate in select e.id from public.estates e loop
    for v_alert in
      select a.*, coalesce(p.full_name, 'Pengguna') as actor_name
      from private.compute_security_alerts(v_estate.id, 2) a
      left join public.profiles p on p.id = a.actor_id
    loop
      with ins as (
        insert into private.sent_reminders (entity_id, user_id, kind)
        select md5(v_alert.alert_key)::uuid, ur.user_id, 'security.alert'
        from public.user_roles ur
        where ur.estate_id = v_estate.id and ur.role = 'super_admin' and ur.revoked_at is null
        on conflict (entity_id, user_id, kind) do nothing
        returning user_id
      )
      select coalesce(array_agg(user_id), '{}'::uuid[]) into v_new_uids from ins;

      if cardinality(v_new_uids) > 0 then
        v_sent := v_sent + private.notify_users(
          v_estate.id,
          v_new_uids,
          'system',
          'Peringatan keamanan',
          format('%s: %s kejadian oleh %s pada %s.', private.security_alert_label(v_alert.kind),
            v_alert.event_count, v_alert.actor_name, to_char(v_alert.alert_date, 'DD-MM-YYYY')),
          '/admin/audit',
          jsonb_build_object('event', 'security.alert', 'kind', v_alert.kind, 'alert_key', v_alert.alert_key),
          'high',
          true
        );
      end if;
    end loop;
  end loop;

  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_sent where id = v_run_id;
  return v_sent;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;
revoke execute on function private.run_security_alerts() from public, anon, authenticated;

-- Anomaly rules (docs/05 §10). Day buckets use the estate timezone; p_days = 1 means today only.
--   reveal_burst            more than 10 successful NIK/KK reveals by one actor in a day
--   reveal_failed           3 or more failed reveals by one actor in a day
--   void_burst              more than 3 cash transactions voided by one actor in a day
--   self_approved_payment   transfer payment approved by the account that submitted it
--   panic_cancel_burst      3 or more panic alarms cancelled by one user in a day
--   bulk_export             more than 5 exports, or more than 3000 exported rows, by one actor in a day
create or replace function private.compute_security_alerts(p_estate_id uuid, p_days integer)
returns table (
  alert_key text,
  kind text,
  severity text,
  alert_date date,
  actor_id uuid,
  event_count integer,
  first_at timestamptz,
  last_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_since timestamptz;
begin
  select coalesce(e.timezone, 'Asia/Jakarta') into v_tz from public.estates e where e.id = p_estate_id;
  if v_tz is null then
    return;
  end if;
  v_since := ((now() at time zone v_tz)::date - (greatest(coalesce(p_days, 1), 1) - 1))::timestamp at time zone v_tz;

  return query
  with raw as (
    select 'reveal_burst'::text as k, 'high'::text as sev, s.actor_id as who,
      (s.created_at at time zone v_tz)::date as d, count(*)::integer as n,
      min(s.created_at) as f, max(s.created_at) as l
    from public.sensitive_access_logs s
    where s.estate_id = p_estate_id and s.success and s.created_at >= v_since
    group by s.actor_id, (s.created_at at time zone v_tz)::date
    having count(*) > 10
    union all
    select 'reveal_failed', 'medium', s.actor_id, (s.created_at at time zone v_tz)::date, count(*)::integer,
      min(s.created_at), max(s.created_at)
    from public.sensitive_access_logs s
    where s.estate_id = p_estate_id and not s.success and s.created_at >= v_since
    group by s.actor_id, (s.created_at at time zone v_tz)::date
    having count(*) >= 3
    union all
    select 'void_burst', 'medium', t.voided_by, (t.voided_at at time zone v_tz)::date, count(*)::integer,
      min(t.voided_at), max(t.voided_at)
    from public.cash_transactions t
    where t.estate_id = p_estate_id and t.voided_at >= v_since and t.voided_by is not null
    group by t.voided_by, (t.voided_at at time zone v_tz)::date
    having count(*) > 3
    union all
    select 'self_approved_payment', 'high', p.reviewed_by, (p.reviewed_at at time zone v_tz)::date, count(*)::integer,
      min(p.reviewed_at), max(p.reviewed_at)
    from public.payments p
    where p.estate_id = p_estate_id and p.status = 'approved' and p.method = 'transfer'
      and p.reviewed_by is not null and p.reviewed_by = p.submitted_by and p.reviewed_at >= v_since
    group by p.reviewed_by, (p.reviewed_at at time zone v_tz)::date
    union all
    select 'panic_cancel_burst', 'low', e.triggered_by, (e.cancelled_at at time zone v_tz)::date, count(*)::integer,
      min(e.cancelled_at), max(e.cancelled_at)
    from public.panic_events e
    where e.estate_id = p_estate_id and e.status = 'cancelled' and e.cancelled_at >= v_since
    group by e.triggered_by, (e.cancelled_at at time zone v_tz)::date
    having count(*) >= 3
    union all
    select 'bulk_export', 'medium', x.actor_id, (x.created_at at time zone v_tz)::date, count(*)::integer,
      min(x.created_at), max(x.created_at)
    from public.data_export_logs x
    where x.estate_id = p_estate_id and x.created_at >= v_since
    group by x.actor_id, (x.created_at at time zone v_tz)::date
    having count(*) > 5 or sum(x.row_count) > 3000
  )
  select r.k || ':' || r.who::text || ':' || r.d::text, r.k, r.sev, r.d, r.who, r.n, r.f, r.l
  from raw r;
end;
$$;
revoke execute on function private.compute_security_alerts(uuid, integer) from public, anon, authenticated;
