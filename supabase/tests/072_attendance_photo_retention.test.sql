begin;
set search_path = public, extensions;
select plan(21);

insert into public.estates (id, name, slug, short_code)
values ('ad720000-0000-4000-8000-000000000001', 'Attendance Retention Test', 'attendance-retention-test', 'ATTRET');
select set_config('test.guard', tests.create_user(
  'attret-guard@kir2.test', 'ad720000-0000-4000-8000-000000000001', '{security}')::text, true);
select set_config('test.coordinator', tests.create_user(
  'attret-coordinator@kir2.test', 'ad720000-0000-4000-8000-000000000001', '{koordinator_security}')::text, true);

insert into public.security_shifts (id, estate_id, user_id, shift_date, start_at, end_at, status,
  check_in_at, check_in_photo_path, check_out_at, check_out_photo_path)
select v.id::uuid, 'ad720000-0000-4000-8000-000000000001', current_setting('test.guard')::uuid,
  (v.end_at - interval '8 hours')::date, v.end_at - interval '8 hours', v.end_at, 'completed',
  v.end_at - interval '8 hours', v.in_path, v.end_at, v.out_path
from (values
  ('ad720000-0000-4000-8000-000000000101', now() - interval '7 months',
    'ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000101/ad720000-0000-4000-8000-000000000201.jpg',
    'ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000101/ad720000-0000-4000-8000-000000000202.png'),
  ('ad720000-0000-4000-8000-000000000102', now() - interval '2 months',
    'ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000102/ad720000-0000-4000-8000-000000000203.jpg',
    'ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000102/ad720000-0000-4000-8000-000000000204.jpg'),
  ('ad720000-0000-4000-8000-000000000103', now() - interval '9 months', null, null)
) as v(id, end_at, in_path, out_path);

insert into storage.objects (bucket_id, name, owner_id) values
  ('security-attendance', 'ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000101/ad720000-0000-4000-8000-000000000201.jpg', current_setting('test.guard')),
  ('security-attendance', 'ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000102/ad720000-0000-4000-8000-000000000203.jpg', current_setting('test.guard'));

select ok(private.is_attendance_photo('ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000101/ad720000-0000-4000-8000-000000000201.jpg'),
  'an attendance photo path is recognised');
select ok(not private.is_attendance_photo('ad720000-0000-4000-8000-000000000001/2026-12/ad720000-0000-4000-8000-000000000201.jpg'),
  'a visitor photo path is not an attendance photo');
select ok(not private.is_attendance_photo('../etc/passwd'), 'arbitrary paths are not attendance photos');

select tests.authenticate_as(current_setting('test.coordinator')::uuid, 'aal2');
select is((select count(*)::integer from storage.objects where bucket_id = 'security-attendance'
  and name like '%/ad720000-0000-4000-8000-000000000101/%'), 1, 'before retirement the coordinator can read the photo');
select tests.clear_auth();

select is(private.retire_attendance_photos(now()), 2, 'the job queues the two photos of the shift that ended 7 months ago');
select is((select check_in_photo_path || coalesce(check_out_photo_path, '') from public.security_shifts
  where id = 'ad720000-0000-4000-8000-000000000101'), null, 'old shifts lose both photo paths');
select ok((select check_in_at is not null and status = 'completed' from public.security_shifts
  where id = 'ad720000-0000-4000-8000-000000000101'), 'the attendance record itself stays');
select is((select count(*)::integer from public.security_shifts
  where id = 'ad720000-0000-4000-8000-000000000102' and check_in_photo_path is not null and check_out_photo_path is not null),
  1, 'photos younger than 6 months are kept');
select is((select count(*)::integer from private.retired_attendance_photos
  where estate_id = 'ad720000-0000-4000-8000-000000000001'), 2, 'both expired photos are queued for Storage deletion');
select is(private.retire_attendance_photos(now()), 0, 'a retry queues nothing again');
select is((select status from public.job_runs where job_name = 'attendance_photo_retention' order by id desc limit 1),
  'success', 'the job run is recorded');

-- Queued photos stop being readable immediately; photos still in retention stay readable for the coordinator
select tests.authenticate_as(current_setting('test.coordinator')::uuid, 'aal2');
select is((select count(*)::integer from storage.objects where bucket_id = 'security-attendance'
  and name like '%/ad720000-0000-4000-8000-000000000101/%'), 0, 'a retired photo is no longer readable');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.coordinator')::uuid, 'aal2');
select is((select count(*)::integer from storage.objects where bucket_id = 'security-attendance'
  and name like '%/ad720000-0000-4000-8000-000000000102/%'), 1, 'photos still inside the retention period stay readable');
select tests.clear_auth();

select throws_ok($$ insert into private.retired_attendance_photos (estate_id, object_path)
  values ('ad720000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001/ad720000-0000-4000-8000-000000000101/ad720000-0000-4000-8000-000000000201.jpg') $$,
  '23514', null, 'a queued path must belong to the estate it is queued for');

-- Queue access
select ok(not has_function_privilege('authenticated', 'public.list_retired_attendance_photos()', 'execute'),
  'clients cannot read the deletion queue');
select ok(not has_function_privilege('authenticated', 'public.finish_retired_attendance_photos(text[])', 'execute'),
  'clients cannot acknowledge deletions');
select ok(not has_table_privilege('authenticated', 'private.retired_attendance_photos', 'select'),
  'clients cannot read the queue table');
set local role service_role;
select is((select count(*)::integer from public.list_retired_attendance_photos()), 2,
  'the service role lists the queued objects');
select lives_ok($$ select public.finish_retired_attendance_photos(
  array['ad720000-0000-4000-8000-000000000001/ad720000-0000-4000-8000-000000000101/ad720000-0000-4000-8000-000000000201.jpg']) $$,
  'the service role acknowledges a deleted object');
reset role;
select is((select count(*)::integer from private.retired_attendance_photos), 1, 'only the acknowledged path left the queue');
select is((select count(*)::integer from cron.job where jobname in ('attendance_photo_retirement', 'attendance_photo_retention')), 2,
  'the retirement and Storage deletion jobs are scheduled');

select * from finish();
rollback;
