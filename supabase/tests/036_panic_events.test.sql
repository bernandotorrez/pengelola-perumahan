begin;
set search_path = public, extensions;
select plan(15);

select set_config('test.panic_reporter', tests.create_user(
  'panic-reporter@kir2.test', '00000000-0000-0000-0000-000000000001'
)::text, true);
select tests.make_resident(current_setting('test.panic_reporter')::uuid, (
  select id from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'
));
select tests.authenticate_as(current_setting('test.panic_reporter')::uuid);
select set_config('test.panic_key', gen_random_uuid()::text, true);
select set_config('test.panic_result',
  public.trigger_panic(p_client_request_id => current_setting('test.panic_key')::uuid)::text, true);
select set_config('test.panic_id', current_setting('test.panic_result')::jsonb ->> 'id', true);
select is((select unit_label from public.get_panic_event(current_setting('test.panic_id')::uuid)),
  'C-1', 'The emergency defaults to the verified resident unit');
select is(public.trigger_panic(p_client_request_id => current_setting('test.panic_key')::uuid),
  current_setting('test.panic_result')::jsonb, 'A retried request returns the original emergency');
select lives_ok(
  $$select public.set_panic_type(current_setting('test.panic_id')::uuid, 'medical')$$,
  'The sender can set the type');
select is((select type::text from public.get_panic_event(current_setting('test.panic_id')::uuid)),
  'medical', 'The new type is visible to the sender');
select throws_ok(
  $$select public.acknowledge_panic(current_setting('test.panic_id')::uuid)$$,
  '42501', 'common.forbidden', 'The sender cannot acknowledge as security');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111112');
select is((select count(*)::integer from public.panic_events where id = current_setting('test.panic_id')::uuid),
  0, 'An unrelated unverified account cannot see the incident');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111109');
select is(public.acknowledge_panic(current_setting('test.panic_id')::uuid) ->> 'acknowledged_by_name',
  'Pak Joko Security', 'The first security response claims the incident');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111110');
select is(public.acknowledge_panic(current_setting('test.panic_id')::uuid) ->> 'acknowledged_by_name',
  'Pak Joko Security', 'A later response does not replace the first');
select throws_ok(
  $$select public.resolve_panic(current_setting('test.panic_id')::uuid, 'resolved', 'Selesai diuji')$$,
  '42501', 'common.forbidden', 'Another officer cannot close the first officer’s incident');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111109');
select lives_ok(
  $$select public.resolve_panic(current_setting('test.panic_id')::uuid, 'resolved', 'Selesai diuji')$$,
  'The responsible officer can close an acknowledged incident');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.panic_reporter')::uuid);
select set_config('test.panic_cancel', public.trigger_panic() ->> 'id', true);
select lives_ok(
  $$select public.cancel_panic(current_setting('test.panic_cancel')::uuid)$$,
  'The sender can cancel in the short window without a reason');
select set_config('test.panic_late', public.trigger_panic() ->> 'id', true);
select tests.clear_auth();
update public.panic_events set cancel_window_ends_at = now() - interval '1 second'
where id = current_setting('test.panic_late')::uuid;
select tests.authenticate_as(current_setting('test.panic_reporter')::uuid);
select throws_ok(
  $$select public.cancel_panic(current_setting('test.panic_late')::uuid)$$,
  'P0001', 'panicBackend.reason_required', 'After the window a reason is required');
select lives_ok(
  $$select public.cancel_panic(current_setting('test.panic_late')::uuid, 'Pengujian selesai')$$,
  'A late cancellation with a reason succeeds');
select throws_ok($$select public.trigger_panic()$$,
  'P0001', 'panicBackend.rate_limit', 'The fourth new incident in an hour is rejected');
select is((select count(*)::integer from public.panic_event_logs
  where panic_event_id = current_setting('test.panic_id')::uuid and action = 'acknowledged'),
  1, 'Only one acknowledgement is written to the incident log');
select * from finish();
rollback;
