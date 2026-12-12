begin;
set search_path = public, extensions;
select plan(18);

select set_config('test.walk_unit', (
  select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'
), true);

select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$select public.visitor_walk_in(current_setting('test.walk_unit')::uuid, 'Tamu uji', 'guest', 'Berkunjung')$$,
  '42501', 'common.forbidden', 'An occupant cannot create a gate request'
);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111109');
select set_config('test.walk_log', public.visitor_walk_in(
  current_setting('test.walk_unit')::uuid, 'Tamu uji', 'guest', 'Berkunjung'
)::text, true);
select set_config('test.walk_timeout', public.visitor_walk_in(
  current_setting('test.walk_unit')::uuid, 'Tamu menunggu', 'guest', 'Berkunjung'
)::text, true);
select is(
  (select status::text from public.visitor_logs where id = current_setting('test.walk_log')::uuid),
  'awaiting_host', 'A walk-in starts pending'
);
select is(
  (select decision_deadline_at - created_at from public.visitor_logs where id = current_setting('test.walk_log')::uuid),
  interval '3 minutes', 'The seeded estate has a three-minute response window'
);
select throws_ok(
  $$select public.visitor_security_decide(current_setting('test.walk_log')::uuid, true, 'Catatan uji')$$,
  'P0001', 'visitor_walk_in.too_early', 'Security must wait for the response window'
);
select set_config('test.walk_courier', public.visitor_courier(
  current_setting('test.walk_unit')::uuid, 'courier', null
)::text, true);
select is(
  (select status::text from public.visitor_logs where id = current_setting('test.walk_courier')::uuid),
  'checked_in', 'A quick courier is checked in immediately'
);
select ok(
  (select visitor_name is null and visitor_type = 'courier'::public.visitor_type
   from public.visitor_logs where id = current_setting('test.walk_courier')::uuid),
  'A quick courier needs no name'
);
select throws_ok(
  $$select public.visitor_courier(current_setting('test.walk_unit')::uuid, 'guest', null)$$,
  'P0001', 'visitor_walk_in.invalid_details', 'The courier workflow rejects other visitor types'
);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111104');
select throws_ok(
  $$select public.visitor_host_decide(current_setting('test.walk_log')::uuid, 'approved')$$,
  '42501', 'common.forbidden', 'An unrelated account cannot decide for the destination household'
);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select is(
  (select count(*) from public.notifications
   where user_id = auth.uid() and data ->> 'visitor_log_id' = current_setting('test.walk_log')),
  1::bigint, 'The destination occupant receives an in-app approval request'
);
select is(
  (select link from public.notifications
   where user_id = auth.uid() and data ->> 'visitor_log_id' = current_setting('test.walk_log')),
  '/tamu?permintaan=' || current_setting('test.walk_log'), 'The request links to the approval card'
);
select public.visitor_host_decide(current_setting('test.walk_log')::uuid, 'approved');
select is(
  (select status::text from public.visitor_logs where id = current_setting('test.walk_log')::uuid),
  'checked_in', 'The destination occupant can admit the visitor'
);
select is(
  (select host_decided_by from public.visitor_logs where id = current_setting('test.walk_log')::uuid),
  auth.uid(), 'The approving account is recorded'
);
select throws_ok(
  $$select public.visitor_host_decide(current_setting('test.walk_log')::uuid, 'rejected')$$,
  'P0001', 'visitor_walk_in.unavailable', 'A completed decision cannot be overwritten'
);
select tests.clear_auth();

update public.visitor_logs set decision_deadline_at = now() - interval '1 second'
where id = current_setting('test.walk_timeout')::uuid;
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select throws_ok(
  $$select public.visitor_host_decide(current_setting('test.walk_timeout')::uuid, 'approved')$$,
  'P0001', 'visitor_walk_in.expired', 'The host cannot decide after the deadline'
);
select tests.clear_auth();

select private.visitor_housekeeping();
select private.visitor_housekeeping();
select is(
  (select count(*) from public.notifications
   where user_id = '11111111-1111-1111-1111-111111111109'
     and data ->> 'visitor_log_id' = current_setting('test.walk_timeout')),
  1::bigint, 'The deadline reminder is sent once per security recipient'
);

select tests.authenticate_as('11111111-1111-1111-1111-111111111109');
select public.visitor_security_decide(current_setting('test.walk_timeout')::uuid, false, 'Tujuan belum bisa dikonfirmasi');
select is(
  (select status::text from public.visitor_logs where id = current_setting('test.walk_timeout')::uuid),
  'denied', 'Security can deny entry after the deadline'
);
select is(
  (select host_decision::text from public.visitor_logs where id = current_setting('test.walk_timeout')::uuid),
  'security_decided', 'The log distinguishes the security decision'
);
select is(
  (select notes from public.visitor_logs where id = current_setting('test.walk_timeout')::uuid),
  'Tujuan belum bisa dikonfirmasi', 'The decision note is recorded'
);
select * from finish();
rollback;
