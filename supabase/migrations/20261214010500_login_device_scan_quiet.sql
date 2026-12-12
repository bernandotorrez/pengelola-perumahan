-- Migration 20261214010500: the device scan runs every 5 minutes, so it records a job_runs row only when it
-- raised a new-device notification, instead of 288 empty rows a day. Failures show up in the pg_cron run details.
create or replace function private.scan_login_devices()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cursor timestamptz;
  v_max timestamptz;
  v_session record;
  v_estate uuid;
  v_label text;
  v_fingerprint text;
  v_has_any boolean;
  v_privileged boolean;
  v_seen integer := 0;
  v_new integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('private.scan_login_devices', 0)) then
    return 0;
  end if;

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
    v_seen := v_seen + 1;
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
  -- Only notifications are worth a row; sessions that were merely re-read stay silent.
  if v_new > 0 then
    insert into public.job_runs (job_name, status, finished_at, rows_affected)
    values ('login_device_scan', 'success', now(), v_new);
  end if;
  return v_new;
end;
$$;
revoke execute on function private.scan_login_devices() from public, anon, authenticated;
