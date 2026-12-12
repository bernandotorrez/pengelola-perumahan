begin;
set search_path = public, extensions;
select plan(18);

-- Seeded users: 101 super_admin, 102 ketua_rw, 106 bendahara, 111 warga (C-12)
insert into public.estates (id, name, slug, short_code)
values ('ad700000-0000-4000-8000-000000000001', 'Export Log Other Estate', 'export-log-other', 'EXPLOG');
select set_config('test.other_admin', tests.create_user(
  'exportlog-admin@other.test', 'ad700000-0000-4000-8000-000000000001', '{super_admin}')::text, true);

-- Writing: board roles only, through the RPC only
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select throws_ok($$ select public.log_data_export('finance_excel', 10) $$, '42501', 'common.forbidden',
  'a resident cannot write export logs');
select throws_ok($$ insert into public.data_export_logs (estate_id, actor_id, kind, row_count)
  values ('00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'finance_excel', 1) $$,
  '42501', null, 'a resident cannot insert into the table directly');

select tests.authenticate_as('11111111-1111-1111-1111-111111111106');
select lives_ok($$ select public.log_data_export('finance_excel', 120) $$, 'the treasurer can log an export');
select throws_ok($$ select public.log_data_export('database_dump', 5) $$, 'P0001', 'export_log.invalid_kind',
  'unknown export kinds are rejected');
select throws_ok($$ select public.log_data_export('finance_pdf', -1) $$, 'P0001', 'export_log.invalid_count',
  'negative row counts are rejected');
select throws_ok($$ select public.log_data_export('finance_pdf', 1000001) $$, 'P0001', 'export_log.invalid_count',
  'absurd row counts are rejected');
select throws_ok($$ insert into public.data_export_logs (estate_id, actor_id, kind, row_count)
  values ('00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111106', 'finance_excel', 1) $$,
  '42501', null, 'board members cannot insert directly either');
select throws_ok($$ update public.data_export_logs set row_count = 0 $$, '42501', null, 'log rows cannot be updated');
select throws_ok($$ delete from public.data_export_logs $$, '42501', null, 'log rows cannot be deleted');
select is((select count(*)::integer from public.data_export_logs), 0, 'a non-super_admin reads no export logs');

-- Reading: super_admin with MFA, own estate only
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal1');
select is((select count(*)::integer from public.data_export_logs), 0, 'super_admin without MFA reads nothing');
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select is((select count(*)::integer from public.data_export_logs where kind = 'finance_excel' and row_count = 120), 1,
  'super_admin with MFA reads the log');
select tests.authenticate_as(current_setting('test.other_admin')::uuid, 'aal2');
select is((select count(*)::integer from public.data_export_logs), 0, 'another estate never sees these logs');

-- Alert rule: > 5 exports, or > 3000 rows, by one actor in a day
select tests.clear_auth();
insert into public.data_export_logs (estate_id, actor_id, kind, row_count)
select '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111102', 'residents_excel', 10
from generate_series(1, 6);
insert into public.data_export_logs (estate_id, actor_id, kind, row_count)
values ('00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111104', 'residents_excel', 3001);
insert into public.data_export_logs (estate_id, actor_id, kind, row_count)
select '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111105', 'finance_pdf', 600
from generate_series(1, 5);

select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select is((select event_count from public.list_security_alerts(1)
  where kind = 'bulk_export' and actor_id = '11111111-1111-1111-1111-111111111102'), 6,
  'six exports in a day raise bulk_export');
select is((select count(*)::integer from public.list_security_alerts(1)
  where kind = 'bulk_export' and actor_id = '11111111-1111-1111-1111-111111111104'), 1,
  'more than 3000 exported rows raise bulk_export');
select is((select count(*)::integer from public.list_security_alerts(1)
  where kind = 'bulk_export' and actor_id = '11111111-1111-1111-1111-111111111105'), 0,
  'exactly five exports totalling exactly 3000 rows is below both limits');
select is((select count(*)::integer from public.list_security_alerts(1)
  where kind = 'bulk_export' and actor_id = '11111111-1111-1111-1111-111111111106'), 0,
  'a single small export is not an alert');

select tests.clear_auth();
select private.run_security_alerts();
select ok(exists (select 1 from public.notifications
  where user_id = '11111111-1111-1111-1111-111111111101' and data ->> 'kind' = 'bulk_export'
    and body like 'Ekspor data massal: 6 kejadian oleh %'),
  'super_admin is notified about bulk exports');

select * from finish();
rollback;
