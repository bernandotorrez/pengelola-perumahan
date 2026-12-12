begin;
set search_path = public, extensions;
select plan(11);

select set_config('test.u1', tests.create_user('ratelimit1@kir2.test', '00000000-0000-0000-0000-000000000001', '{}', null, 'Pengekspor Cepat')::text, true);
select set_config('test.u2', tests.create_user('ratelimit2@kir2.test', '00000000-0000-0000-0000-000000000001', '{}', null, 'Pengekspor Lain')::text, true);

select set_config('test.u3', tests.create_user('ratelimit3@kir2.test', '00000000-0000-0000-0000-000000000001', '{}', null, 'Pemilik Perangkat')::text, true);

insert into private.login_devices (user_id, fingerprint, estate_id, label, is_baseline)
values (current_setting('test.u3')::uuid, repeat('a', 64), '00000000-0000-0000-0000-000000000001', 'Chrome di Windows', true);

-- Exports from more than an hour ago never count
insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, new_data, created_at)
select '00000000-0000-0000-0000-000000000001', current_setting('test.u1')::uuid, 'account.export', 'profiles',
  current_setting('test.u1')::uuid, '{}'::jsonb, now() - interval '2 hours'
from generate_series(1, 6);

select tests.authenticate_as(current_setting('test.u1')::uuid);
select lives_ok($$ select public.export_my_data() $$, 'old exports do not count against the limit');
select lives_ok($$ select public.export_my_data() $$, 'second export in the hour');
select lives_ok($$ select public.export_my_data() $$, 'third export in the hour');
select lives_ok($$ select public.export_my_data() $$, 'fourth export in the hour');
select lives_ok($$ select public.export_my_data() $$, 'fifth export in the hour');
select throws_ok($$ select public.export_my_data() $$, 'P0001', 'privacy_tools.export_rate_limited',
  'the sixth export within an hour is refused');

do $$
declare
  v_detail text;
begin
  begin
    perform public.export_my_data();
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
  end;
  perform set_config('test.retry_after', coalesce(v_detail, ''), true);
end $$;
select ok(current_setting('test.retry_after')::integer between 1 and 3600, 'the error carries the seconds until the next export is allowed');

select tests.clear_auth();
select is((select count(*)::integer from public.audit_logs where action = 'account.export'
  and actor_id = current_setting('test.u1')::uuid and created_at > now() - interval '1 hour'), 5,
  'refused attempts are not logged as exports');

select tests.authenticate_as(current_setting('test.u2')::uuid);
select lives_ok($$ select public.export_my_data() $$, 'the limit is per user');

select tests.clear_auth();
select ok(not has_function_privilege('authenticated', 'private.export_my_data_core()', 'execute'),
  'the unlimited core function is not callable by clients');

-- Wrapper output: login devices are part of the personal data, fingerprints are not
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.u3')::uuid);
create temp table export_result as select public.export_my_data() as doc;
grant select on export_result to authenticated;
select ok((select doc #>> '{login_devices,0,device}' = 'Chrome di Windows' and doc::text !~ 'aaaaaaaaaaaaaaaa' from export_result),
  'the export lists known login devices without fingerprints');

select * from finish();
rollback;
