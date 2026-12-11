begin;
select extensions.plan(18);

insert into public.estates (id, name, slug, short_code) values
  ('20400000-0000-4000-8000-000000000001', 'Schedule Test', 'schedule-test', 'SCH'),
  ('20400000-0000-4000-8000-000000000002', 'Other Schedule Test', 'schedule-other', 'OTHR');

select set_config('test.coordinator', tests.create_user(
  'schedule-coordinator@kir2.test', '20400000-0000-4000-8000-000000000001',
  array['koordinator_security']::public.app_role[]
)::text, true);
select set_config('test.guard', tests.create_user(
  'schedule-guard@kir2.test', '20400000-0000-4000-8000-000000000001',
  array['security']::public.app_role[], null, 'Petugas Uji'
)::text, true);
select set_config('test.peer', tests.create_user(
  'schedule-peer@kir2.test', '20400000-0000-4000-8000-000000000001',
  array['security']::public.app_role[]
)::text, true);
select set_config('test.resident', tests.create_user(
  'schedule-resident@kir2.test', '20400000-0000-4000-8000-000000000001'
)::text, true);
select set_config('test.outsider', tests.create_user(
  'schedule-outsider@kir2.test', '20400000-0000-4000-8000-000000000002',
  array['security']::public.app_role[]
)::text, true);

select extensions.is(
  (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
    and relname in ('security_posts', 'shift_templates', 'security_shifts')),
  3::bigint, 'All schedule tables enforce RLS'
);
select extensions.is(
  (select count(*) from public.shift_templates
    where estate_id = '20400000-0000-4000-8000-000000000001'),
  3::bigint, 'New estates start with three shift templates'
);

select tests.authenticate_as(current_setting('test.coordinator')::uuid, 'aal2');
select set_config('test.post', (select id::text from public.security_posts where name = 'Pos Utama'), true);
select set_config('test.night', (select id::text from public.shift_templates where name = 'Malam'), true);
select set_config('test.morning', (select id::text from public.shift_templates where name = 'Pagi'), true);
insert into public.shift_templates (estate_id, name, start_time, end_time)
values ('20400000-0000-4000-8000-000000000001', 'Awal', '05:00', '07:00');
select set_config('test.overlapping', (select id::text from public.shift_templates where name = 'Awal'), true);

select set_config('test.night_shift', public.save_security_shift(
  current_setting('test.guard')::uuid, current_setting('test.post')::uuid,
  current_setting('test.night')::uuid, '2030-03-18'
)::text, true);
select extensions.is(
  (select start_at from public.security_shifts where id = current_setting('test.night_shift')::uuid),
  '2030-03-18 15:00:00+00'::timestamptz, 'Shift begins at local 22:00'
);
select extensions.is(
  (select end_at from public.security_shifts where id = current_setting('test.night_shift')::uuid),
  '2030-03-18 23:00:00+00'::timestamptz, 'Night shift ends the next local day'
);
select extensions.throws_ok(
  format('select public.save_security_shift(%L, %L, %L, %L)', current_setting('test.guard'),
    current_setting('test.post'), current_setting('test.overlapping'), '2030-03-19'),
  '23P01', 'shift.overlap', 'An overlapping shift reports a scheduling error'
);
select extensions.lives_ok(
  format('select public.save_security_shift(%L, %L, %L, %L)', current_setting('test.guard'),
    current_setting('test.post'), current_setting('test.morning'), '2030-03-19'),
  'Half-open ranges allow shifts that touch at the boundary'
);
select extensions.throws_ok(
  format('select public.save_security_shift(%L, %L, %L, %L)', current_setting('test.outsider'),
    current_setting('test.post'), current_setting('test.night'), '2030-03-19'),
  '22023', 'common.invalid_input', 'A guard from another estate cannot be assigned'
);
select extensions.is(
  (select count(*) from public.get_security_staff()),
  2::bigint, 'Assignment picker includes only local active guards'
);

select public.save_security_shift(
  current_setting('test.guard')::uuid, current_setting('test.post')::uuid,
  current_setting('test.night')::uuid, '2030-03-25'
);
select extensions.results_eq(
  $$select copied_count, conflict_count, skipped_count
    from public.copy_security_schedule('2030-03-18', '2030-03-19', '2030-03-25')$$,
  $$values (1, 1, 0)$$,
  'Schedule copying preserves existing shifts and reports collisions'
);
select public.save_security_shift(
  current_setting('test.guard')::uuid, current_setting('test.post')::uuid, current_setting('test.night')::uuid,
  (now() at time zone 'Asia/Jakarta')::date - 2
);
select tests.clear_auth();

-- A relative interval keeps the on-duty test independent of the time of day.
insert into public.security_shifts (estate_id, user_id, post_id, shift_date, start_at, end_at)
values ('20400000-0000-4000-8000-000000000001', current_setting('test.guard')::uuid,
  current_setting('test.post')::uuid, (now() at time zone 'Asia/Jakarta')::date,
  now() - interval '1 hour', now() + interval '1 hour');

select tests.authenticate_as(current_setting('test.peer')::uuid);
select extensions.is((select count(*) from public.security_shifts), 0::bigint,
  'A guard cannot read a colleague’s full shift records');
select extensions.is(
  (select count(*) from public.get_security_roster('2030-03-18', '2030-03-19') where full_name = 'Petugas Uji'),
  2::bigint, 'A guard sees the restricted colleague roster'
);
select extensions.is((select count(*) from public.v_security_on_duty), 0::bigint,
  'The on-duty view respects base-table policies');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.resident')::uuid);
select extensions.is((select count(*) from public.security_posts), 0::bigint,
  'Residents cannot read post records directly');
select extensions.throws_ok(
  $$select * from public.get_security_roster('2030-03-18', '2030-03-19')$$,
  '42501', 'common.forbidden', 'Residents cannot read the restricted roster'
);
select extensions.is((select full_name from public.get_on_duty_security()), 'Petugas Uji',
  'A scheduled shift is on duty before check-in');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.outsider')::uuid);
select extensions.is((select count(*) from public.get_on_duty_security()), 0::bigint,
  'On-duty information does not cross estate boundaries');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.coordinator')::uuid, 'aal2');
select public.cancel_security_shift(current_setting('test.night_shift')::uuid);
select extensions.is(
  (select status::text from public.security_shifts where id = current_setting('test.night_shift')::uuid),
  'cancelled', 'Cancellation preserves the shift record'
);
select extensions.lives_ok(
  format('select public.save_security_shift(%L, %L, %L, %L)', current_setting('test.guard'),
    current_setting('test.post'), current_setting('test.night'), '2030-03-18'),
  'A cancelled shift no longer blocks scheduling'
);

select * from extensions.finish();
rollback;
