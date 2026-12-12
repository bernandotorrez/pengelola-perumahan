begin;
select extensions.plan(13);

insert into public.estates (id, name, slug, short_code)
values ('ad500000-0000-4000-8000-000000000001', 'Attendance Test', 'attendance-test', 'ATTEND');
select set_config('test.attendance_guard', tests.create_user(
  'attendance-guard@kir2.test', 'ad500000-0000-4000-8000-000000000001', '{security}'
)::text, true);
select set_config('test.attendance_peer', tests.create_user(
  'attendance-peer@kir2.test', 'ad500000-0000-4000-8000-000000000001', '{security}'
)::text, true);
select set_config('test.attendance_coordinator', tests.create_user(
  'attendance-coordinator@kir2.test', 'ad500000-0000-4000-8000-000000000001', '{koordinator_security}'
)::text, true);

insert into public.security_shifts (id, estate_id, user_id, shift_date, start_at, end_at)
select id::uuid, 'ad500000-0000-4000-8000-000000000001',
  current_setting('test.attendance_' || officer)::uuid,
  (start_at at time zone 'Asia/Jakarta')::date, start_at, end_at
from (values
  ('ad500000-0000-4000-8000-000000000101', 'guard', now() - interval '16 minutes', now() + interval '4 hours'),
  ('ad500000-0000-4000-8000-000000000102', 'guard', now() - interval '8 hours', now() - interval '4 hours'),
  ('ad500000-0000-4000-8000-000000000103', 'guard', now() + interval '1 day', now() + interval '28 hours'),
  ('ad500000-0000-4000-8000-000000000104', 'peer', now() + interval '1 day', now() + interval '28 hours')
) as shifts(id, officer, start_at, end_at);

select set_config('test.attendance_in_path',
  'ad500000-0000-4000-8000-000000000001/ad500000-0000-4000-8000-000000000101/ad500000-0000-4000-8000-000000000201.jpg', true);
select set_config('test.attendance_out_path',
  'ad500000-0000-4000-8000-000000000001/ad500000-0000-4000-8000-000000000101/ad500000-0000-4000-8000-000000000202.jpg', true);

select tests.authenticate_as(current_setting('test.attendance_peer')::uuid);
select extensions.throws_ok(
  format('select public.security_check_in(%L, %L, -6, 106)',
    'ad500000-0000-4000-8000-000000000101', current_setting('test.attendance_in_path')),
  '42501', 'common.forbidden', 'A security officer cannot check in to another officer’s shift'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.attendance_guard')::uuid);
select extensions.throws_ok(
  format('select public.security_check_in(%L, %L, -6, 106)',
    'ad500000-0000-4000-8000-000000000102', current_setting('test.attendance_in_path')),
  'P0001', 'security_attendance.window_closed', 'Server validates the check-in window'
);
select extensions.throws_ok(
  format('select public.security_check_in(%L, %L, -6, 106)',
    'ad500000-0000-4000-8000-000000000101', current_setting('test.attendance_in_path')),
  'P0001', 'security_attendance.invalid_photo', 'A shift requires an uploaded selfie'
);
insert into storage.objects (bucket_id, name, owner_id)
values ('security-attendance', current_setting('test.attendance_in_path'), auth.uid()::text);
select public.security_check_in(
  'ad500000-0000-4000-8000-000000000101', current_setting('test.attendance_in_path'), -6, 106
);
select extensions.is(
  (select status::text from public.security_shifts where id = 'ad500000-0000-4000-8000-000000000101'),
  'on_duty', 'Check-in starts the shift'
);
select extensions.ok(
  (select is_late from public.security_shifts where id = 'ad500000-0000-4000-8000-000000000101'),
  'Check-in over 15 minutes late is marked'
);
select extensions.lives_ok(
  format('select public.security_check_in(%L, %L, -6, 106)',
    'ad500000-0000-4000-8000-000000000101', current_setting('test.attendance_in_path')),
  'Retrying the same submission succeeds'
);
insert into storage.objects (bucket_id, name, owner_id)
values ('security-attendance', current_setting('test.attendance_out_path'), auth.uid()::text);
select public.security_check_out(
  'ad500000-0000-4000-8000-000000000101', current_setting('test.attendance_out_path'), -6, 106
);
select extensions.is(
  (select status::text from public.security_shifts where id = 'ad500000-0000-4000-8000-000000000101'),
  'completed', 'Check-out completes the shift'
);

select set_config('test.attendance_swap', public.request_shift_swap(
  'ad500000-0000-4000-8000-000000000103', current_setting('test.attendance_peer')::uuid,
  'ad500000-0000-4000-8000-000000000104'
)::text, true);
select extensions.is(
  (select status::text from public.shift_swap_requests where id = current_setting('test.attendance_swap')::uuid),
  'pending_peer', 'Peer receives the swap request first'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.attendance_peer')::uuid);
select extensions.is(
  (select count(*)::integer from storage.objects where name = current_setting('test.attendance_in_path')),
  0, 'Other security officers cannot read the selfie'
);
select public.respond_shift_swap(current_setting('test.attendance_swap')::uuid, true);
select extensions.is(
  (select status::text from public.shift_swap_requests where id = current_setting('test.attendance_swap')::uuid),
  'pending_coordinator', 'An accepted request waits for the coordinator'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.attendance_coordinator')::uuid, 'aal2');
select public.decide_shift_swap(current_setting('test.attendance_swap')::uuid, true);
select extensions.is(
  (select user_id::text from public.security_shifts where id = 'ad500000-0000-4000-8000-000000000103'),
  current_setting('test.attendance_peer'), 'Coordinator approval reassigns the first shift'
);
select extensions.is(
  (select user_id::text from public.security_shifts where id = 'ad500000-0000-4000-8000-000000000104'),
  current_setting('test.attendance_guard'), 'The matching shift swaps atomically'
);
select extensions.is(
  (select completed_count from public.get_security_attendance_summary(
      (select shift_date from public.security_shifts where id = 'ad500000-0000-4000-8000-000000000101'))
    where user_id = current_setting('test.attendance_guard')::uuid),
  1, 'The monthly summary counts completed attendance'
);
select * from extensions.finish();
rollback;
