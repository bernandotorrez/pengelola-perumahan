-- Migration 20261214010200: "login from a new device" detection (T4.06)
-- docs/05-security.md §10. Supabase Auth owns auth.sessions, so no trigger is attached to it. A pg_cron job
-- scans new sessions every 5 minutes and compares a coarse device fingerprint with the devices already seen
-- for that account.
--   * the first device ever seen for an account is recorded silently (is_baseline);
--   * a later unseen fingerprint on a board / security / super_admin account raises an alert row
--     (surfaced by compute_security_alerts) and a notification to the account owner.
-- The raw IP address and raw user agent are never copied: only a coarse "browser on OS" label and its SHA-256.

create table private.login_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  estate_id uuid not null references public.estates(id),
  label text not null check (char_length(label) <= 80),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  is_baseline boolean not null default false,
  alert boolean not null default false,
  primary key (user_id, fingerprint)
);
create index login_devices_estate_alert_idx on private.login_devices (estate_id, first_seen_at desc) where alert;
alter table private.login_devices enable row level security;
revoke all on private.login_devices from public, anon, authenticated;

create table private.login_device_scan_state (
  id boolean primary key default true check (id),
  last_session_at timestamptz not null
);
alter table private.login_device_scan_state enable row level security;
revoke all on private.login_device_scan_state from public, anon, authenticated;

-- Coarse label: browser family + operating system. Version numbers are left out on purpose so routine browser
-- updates do not look like a new device. Two computers with the same browser and OS are indistinguishable.
create function private.login_device_label(p_user_agent text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(btrim(p_user_agent), '') is null then 'Perangkat tidak dikenal'
    else
      (case
        when p_user_agent ~* '; wv\)' then 'Aplikasi SatuPagar'
        when p_user_agent ~* 'Edg(e|A|iOS)?/' then 'Edge'
        when p_user_agent ~* 'OPR/|Opera' then 'Opera'
        when p_user_agent ~* 'SamsungBrowser' then 'Samsung Internet'
        when p_user_agent ~* 'Firefox/|FxiOS' then 'Firefox'
        when p_user_agent ~* 'Chrome/|CriOS' then 'Chrome'
        when p_user_agent ~* 'Safari/' then 'Safari'
        else 'Peramban lain'
      end)
      || ' di ' ||
      (case
        when p_user_agent ~* 'Windows' then 'Windows'
        when p_user_agent ~* 'Android' then 'Android'
        when p_user_agent ~* 'iPhone|iPad|iPod' then 'iOS'
        when p_user_agent ~* 'Mac OS X|Macintosh' then 'macOS'
        when p_user_agent ~* 'CrOS' then 'ChromeOS'
        when p_user_agent ~* 'Linux|X11' then 'Linux'
        else 'sistem lain'
      end)
  end
$$;
revoke execute on function private.login_device_label(text) from public, anon, authenticated;

create function private.login_device_fingerprint(p_user_agent text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(private.login_device_label(p_user_agent), 'sha256'), 'hex')
$$;
revoke execute on function private.login_device_fingerprint(text) from public, anon, authenticated;

-- Existing sessions become the silent baseline so deploying this does not alert on current logins.
insert into private.login_devices (user_id, fingerprint, estate_id, label, first_seen_at, last_seen_at, is_baseline)
select s.user_id, private.login_device_fingerprint(s.user_agent), p.estate_id,
  private.login_device_label(s.user_agent), min(s.created_at), max(s.created_at), true
from auth.sessions s
join public.profiles p on p.id = s.user_id and p.estate_id is not null and p.anonymized_at is null
group by s.user_id, private.login_device_fingerprint(s.user_agent), p.estate_id, private.login_device_label(s.user_agent)
on conflict do nothing;

insert into private.login_device_scan_state (id, last_session_at)
values (true, coalesce((select max(created_at) from auth.sessions), now()));

create function private.scan_login_devices()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_id bigint;
  v_cursor timestamptz;
  v_max timestamptz;
  v_session record;
  v_estate uuid;
  v_label text;
  v_fingerprint text;
  v_has_any boolean;
  v_privileged boolean;
  v_new integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('private.scan_login_devices', 0)) then
    return 0;
  end if;
  insert into public.job_runs (job_name, status) values ('login_device_scan', 'running') returning id into v_run_id;

  select last_session_at into v_cursor from private.login_device_scan_state where id;
  v_cursor := coalesce(v_cursor, now() - interval '1 hour');
  v_max := v_cursor;

  -- Two minutes of overlap cover sessions committed slightly out of order; every step below is idempotent.
  for v_session in
    select s.id, s.user_id, s.created_at, s.user_agent
    from auth.sessions s
    where s.created_at > v_cursor - interval '2 minutes'
    order by s.created_at, s.id
  loop
    v_max := greatest(v_max, v_session.created_at);
    select p.estate_id into v_estate from public.profiles p
    where p.id = v_session.user_id and p.anonymized_at is null;
    if v_estate is null then
      continue;
    end if;

    v_label := private.login_device_label(v_session.user_agent);
    v_fingerprint := private.login_device_fingerprint(v_session.user_agent);

    update private.login_devices d
    set last_seen_at = greatest(d.last_seen_at, v_session.created_at)
    where d.user_id = v_session.user_id and d.fingerprint = v_fingerprint;
    if found then
      continue;
    end if;

    select exists (select 1 from private.login_devices d where d.user_id = v_session.user_id) into v_has_any;
    select exists (
      select 1 from public.user_roles ur
      where ur.user_id = v_session.user_id and ur.estate_id = v_estate and ur.revoked_at is null
        and ur.role in ('super_admin', 'ketua_rw', 'ketua_rt', 'bendahara', 'sekretaris', 'koordinator_security', 'security')
    ) into v_privileged;

    insert into private.login_devices (user_id, fingerprint, estate_id, label, first_seen_at, last_seen_at, is_baseline, alert)
    values (v_session.user_id, v_fingerprint, v_estate, v_label, v_session.created_at, v_session.created_at,
      not v_has_any, v_has_any and v_privileged);

    if v_has_any and v_privileged then
      v_new := v_new + private.notify_users(
        v_estate,
        array[v_session.user_id],
        'system',
        'Login baru dari perangkat ' || v_label,
        'Akun Anda masuk dari perangkat yang belum pernah dipakai sebelumnya. Jika ini bukan Anda, segera ganti kata sandi dan keluarkan sesi lain.',
        '/akun/keamanan',
        jsonb_build_object('event', 'security.new_device', 'device', v_label),
        'high',
        true
      );
    end if;
  end loop;

  update private.login_device_scan_state set last_session_at = v_max where id;
  update public.job_runs set finished_at = now(), status = 'success', rows_affected = v_new where id = v_run_id;
  return v_new;
exception when others then
  if v_run_id is not null then
    update public.job_runs set finished_at = now(), status = 'failed', error = sqlerrm where id = v_run_id;
  end if;
  raise;
end;
$$;
revoke execute on function private.scan_login_devices() from public, anon, authenticated;

-- Forget a user's devices when the account is anonymised (UU PDP erasure).
create function private.forget_login_devices_on_anonymize()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.login_devices where user_id = new.id;
  return new;
end;
$$;
revoke execute on function private.forget_login_devices_on_anonymize() from public, anon, authenticated;

create trigger profiles_forget_login_devices
  after update of anonymized_at on public.profiles
  for each row when (old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.forget_login_devices_on_anonymize();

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
    when 'new_device' then 'Login dari perangkat baru'
    else 'Pembatalan alarm darurat berulang'
  end
$$;

-- Adds the new_device rule next to the five existing ones plus bulk_export (docs/05 §10).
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
    union all
    select 'new_device', 'medium', d.user_id, (d.first_seen_at at time zone v_tz)::date, count(*)::integer,
      min(d.first_seen_at), max(d.first_seen_at)
    from private.login_devices d
    where d.estate_id = p_estate_id and d.alert and d.first_seen_at >= v_since
    group by d.user_id, (d.first_seen_at at time zone v_tz)::date
  )
  select r.k || ':' || r.who::text || ':' || r.d::text, r.k, r.sev, r.d, r.who, r.n, r.f, r.l
  from raw r;
end;
$$;
revoke execute on function private.compute_security_alerts(uuid, integer) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'login_device_scan') then
      perform cron.unschedule('login_device_scan');
    end if;
    perform cron.schedule('login_device_scan', '*/5 * * * *', 'select private.scan_login_devices()');
  end if;
end;
$$;
