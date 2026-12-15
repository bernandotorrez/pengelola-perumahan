begin;
set search_path = public, extensions;
select plan(18);

select set_config('test.panic_dispatch_reporter', tests.create_user(
  'panic-dispatch-reporter@kir2.test', '00000000-0000-0000-0000-000000000001'
)::text, true);
select tests.make_resident(current_setting('test.panic_dispatch_reporter')::uuid, (
  select id from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-2'
));
select set_config('test.panic_neighbor', tests.create_user(
  'panic-neighbor@kir2.test', '00000000-0000-0000-0000-000000000001'
)::text, true);
select tests.make_resident(current_setting('test.panic_neighbor')::uuid, (
  select id from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'
));
select set_config('test.panic_far_resident', tests.create_user(
  'panic-far-resident@kir2.test', '00000000-0000-0000-0000-000000000001'
)::text, true);
select tests.make_resident(current_setting('test.panic_far_resident')::uuid, (
  select id from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'F-1'
));
select set_config('test.panic_pending_resident', tests.create_user(
  'panic-pending-resident@kir2.test', '00000000-0000-0000-0000-000000000001'
)::text, true);
select tests.make_resident(current_setting('test.panic_pending_resident')::uuid, (
  select id from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'A-1'
), 'pending_verification');
select set_config('test.panic_other_estate_staff', tests.create_user(
  'panic-other-estate@demo.test', '00000000-0000-0000-0000-000000000002', array['bendahara']::public.app_role[]
)::text, true);
select tests.authenticate_as(current_setting('test.panic_dispatch_reporter')::uuid);
select set_config('test.panic_first', public.trigger_panic() ->> 'id', true);
select public.cancel_panic(current_setting('test.panic_first')::uuid);
select set_config('test.panic_open', public.trigger_panic() ->> 'id', true);
select set_config('test.panic_ack', public.trigger_panic() ->> 'id', true);
select tests.clear_auth();

select ok(exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and stage = 'initial' and user_id = '11111111-1111-1111-1111-111111111109'
), 'The alert reaches security immediately or falls back to all guards');
select ok(exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and stage = 'initial' and user_id = '11111111-1111-1111-1111-111111111105'
), 'The related RT chair receives the alert immediately');
select ok(not exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and user_id = current_setting('test.panic_neighbor')::uuid
), 'The same-block neighbor is excluded from initial delivery');

select private.process_panic_browser_watchdog(now() + interval '9 seconds');
select ok(not exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid and stage = 'neighbors'
), 'The neighbor stage waits for the cancellation window');
select private.process_panic_browser_watchdog(now() + interval '10 seconds');
select ok(not exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_first')::uuid and stage = 'neighbors'
), 'A cancelled alert never reaches neighbors');
select ok(exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and stage = 'neighbors' and user_id = current_setting('test.panic_neighbor')::uuid
), 'The same-block neighbor receives the running alert after the window');
select tests.authenticate_as(current_setting('test.panic_neighbor')::uuid);
select lives_ok($$select public.join_panic_response(current_setting('test.panic_open')::uuid)$$,
  'A neighbor can log that they are helping');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111109');
select public.acknowledge_panic(current_setting('test.panic_ack')::uuid);
select tests.clear_auth();

select private.process_panic_browser_watchdog(now() + interval '59 seconds');
select ok((select escalated_at is null from public.panic_events where id = current_setting('test.panic_open')::uuid),
  'The alert is not escalated before the threshold');
select private.process_panic_browser_watchdog(now() + interval '60 seconds');
select private.process_panic_browser_watchdog(now() + interval '61 seconds');
select ok((select escalated_at is not null from public.panic_events where id = current_setting('test.panic_open')::uuid),
  'A non-officer helping does not prevent escalation');
select ok((select escalated_at is null from public.panic_events where id = current_setting('test.panic_ack')::uuid),
  'Security acknowledgement prevents escalation');
select is((select count(*)::integer from public.panic_event_logs
  where panic_event_id = current_setting('test.panic_open')::uuid and action = 'escalated'),
  1, 'Retrying the watchdog does not duplicate escalation');
select is((select count(*)::integer from public.notifications
  where category = 'panic' and data ->> 'event_id' = current_setting('test.panic_open')
    and user_id = '11111111-1111-1111-1111-111111111102'),
  1, 'RW is alerted once with the whole estate and not again at escalation');
select ok(exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and stage = 'neighbors' and user_id = current_setting('test.panic_far_resident')::uuid
), 'A verified resident of another block receives the running alert after the window');
select ok(exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and stage = 'neighbors' and user_id = '11111111-1111-1111-1111-111111111106'
), 'Board members such as the treasurer receive the running alert after the window');
select ok(not exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and user_id = current_setting('test.panic_pending_resident')::uuid
), 'An account whose household is still pending verification is not alerted');
select ok(not exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and user_id = current_setting('test.panic_dispatch_reporter')::uuid
), 'The sender never receives their own alert');
select ok(not exists (
  select 1 from public.panic_recipients where panic_event_id = current_setting('test.panic_open')::uuid
    and user_id = current_setting('test.panic_other_estate_staff')::uuid
), 'Staff of another estate are never alerted');
select ok((select bool_and(push_requested) and count(*) > 0 from public.notifications
  where category = 'panic' and data ->> 'event_id' = current_setting('test.panic_open')),
  'Panic notifications request a push so closed apps are woken');
select * from finish();
rollback;
