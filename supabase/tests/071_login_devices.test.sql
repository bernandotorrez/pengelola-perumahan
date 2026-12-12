begin;
set search_path = public, extensions;
select plan(23);

select set_config('test.board', tests.create_user(
  'device-board@kir2.test', '00000000-0000-0000-0000-000000000001', '{bendahara}', null, 'Bu Bendahara Uji')::text, true);
select set_config('test.guard', tests.create_user(
  'device-guard@kir2.test', '00000000-0000-0000-0000-000000000001', '{security}', null, 'Petugas Uji')::text, true);
select set_config('test.resident', tests.create_user(
  'device-resident@kir2.test', '00000000-0000-0000-0000-000000000001', '{}', null, 'Warga Uji Perangkat')::text, true);

-- Label and fingerprint
select is(private.login_device_label('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'),
  'Chrome di Windows', 'a desktop Chrome user agent is labelled by browser and OS');
select is(private.login_device_label('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36 Edg/134.0.0.0'),
  'Edge di Windows', 'Edge is told apart from Chrome');
select is(private.login_device_label('Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36'),
  'Aplikasi SatuPagar di Android', 'the Android WebView shell is the app');
select is(private.login_device_label('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'),
  'Safari di iOS', 'iPhone Safari is labelled');
select is(private.login_device_label(null), 'Perangkat tidak dikenal', 'a missing user agent has a neutral label');
select is(private.login_device_fingerprint('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36'),
  private.login_device_fingerprint('Mozilla/5.0 (Windows NT 10.0) Chrome/140.1.2.3 Safari/537.36'),
  'a browser version bump keeps the same fingerprint');
select isnt(private.login_device_fingerprint('Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0 Safari/537.36'),
  private.login_device_fingerprint('Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0'),
  'another browser and OS has another fingerprint');
select is((select count(*)::integer from information_schema.columns
  where table_schema = 'private' and table_name = 'login_devices' and column_name in ('ip', 'user_agent', 'raw_user_agent')),
  0, 'neither the raw user agent nor the IP address is stored');
select ok(not has_table_privilege('authenticated', 'private.login_devices', 'select'),
  'clients cannot read the device table');

-- Sessions: the board member logs in from Windows twice (new Chrome version) and then from an iPhone
update private.login_device_scan_state set last_session_at = now() - interval '1 hour';
insert into auth.sessions (id, user_id, created_at, updated_at, user_agent, ip)
select gen_random_uuid(), u::uuid, now() - make_interval(mins => m), now() - make_interval(mins => m), ua, '203.0.113.9'::inet
from (values
  (current_setting('test.board'), 30, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'),
  (current_setting('test.board'), 20, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/132.0.0.0 Safari/537.36'),
  (current_setting('test.board'), 10, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1'),
  (current_setting('test.guard'), 25, 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36'),
  (current_setting('test.guard'), 5, 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0'),
  (current_setting('test.resident'), 15, 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'),
  (current_setting('test.resident'), 3, 'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0')
) as v(u, m, ua);

select is(private.scan_login_devices(), 2, 'the scan notifies the two privileged accounts that used a second device');
select is((select count(*)::integer from private.login_devices where user_id = current_setting('test.board')::uuid), 2,
  'two distinct devices are known for the board member');
select is((select is_baseline from private.login_devices
  where user_id = current_setting('test.board')::uuid and label = 'Chrome di Windows'), true,
  'the first device of an account is a silent baseline');
select is((select alert from private.login_devices
  where user_id = current_setting('test.board')::uuid and label = 'Safari di iOS'), true,
  'a later new device of a board account is an alert');
select is((select count(*)::integer from private.login_devices
  where user_id = current_setting('test.resident')::uuid and not alert), 2,
  'a resident account records devices but never alerts');
select is((select title from public.notifications
  where user_id = current_setting('test.board')::uuid and data ->> 'event' = 'security.new_device'),
  'Login baru dari perangkat Safari di iOS', 'the account owner is told about the new device');
select is((select count(*)::integer from public.notifications
  where user_id = current_setting('test.resident')::uuid and data ->> 'event' = 'security.new_device'), 0,
  'residents get no new-device notification');
select is((select count(*)::integer from public.notifications
  where user_id = current_setting('test.guard')::uuid and data ->> 'event' = 'security.new_device'), 1,
  'security officers are covered too');
select is(private.scan_login_devices(), 0, 'rescanning the same sessions raises nothing new');

-- Alerts: visible to super_admin in list_security_alerts, notified through run_security_alerts
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select is((select event_count from public.list_security_alerts(1)
  where kind = 'new_device' and actor_id = current_setting('test.board')::uuid), 1,
  'super_admin sees the new_device alert');
select is((select count(*)::integer from public.list_security_alerts(1)
  where kind = 'new_device' and actor_id = current_setting('test.resident')::uuid), 0,
  'no alert for the resident account');
select tests.clear_auth();
select private.run_security_alerts();
select ok(exists (select 1 from public.notifications
  where user_id = '11111111-1111-1111-1111-111111111101' and data ->> 'kind' = 'new_device'
    and body like 'Login dari perangkat baru: 1 kejadian oleh Bu Bendahara Uji pada %'),
  'super_admin is notified through the alert job');

-- Erasure and scheduling
update public.profiles set anonymized_at = now() where id = current_setting('test.board')::uuid;
select is((select count(*)::integer from private.login_devices where user_id = current_setting('test.board')::uuid), 0,
  'anonymising an account forgets its devices');
select is((select count(*)::integer from cron.job where jobname = 'login_device_scan'), 1, 'the scan is scheduled');

select * from finish();
rollback;
