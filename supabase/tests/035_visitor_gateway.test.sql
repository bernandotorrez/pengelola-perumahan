begin;
set search_path = public, extensions;
select plan(12);

select set_config('test.gateway_unit', (
  select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'
), true);
insert into public.visitor_watchlist (estate_id, vehicle_plate, reason)
values ('00000000-0000-0000-0000-000000000001', 'B1234TEST', 'Kendaraan uji');
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select set_config('test.gateway_token', public.create_visitor_pass(
  p_unit_id => current_setting('test.gateway_unit')::uuid, p_visitor_name => 'Pengunjung Scanner',
  p_type => 'guest', p_plate => 'B 1234 TEST', p_valid_from => now() - interval '10 minutes',
  p_valid_until => now() + interval '1 hour'
) ->> 'token', true);
select throws_ok(
  $$select public.preview_visitor_entry(current_setting('test.gateway_token'))$$,
  '42501', 'common.forbidden', 'The host cannot operate the gate'
);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111109');
select is(public.preview_visitor_entry(current_setting('test.gateway_token')) ->> 'unit_label', 'C-12',
  'Security previews the specific destination before confirming');
select is(public.preview_visitor_entry(current_setting('test.gateway_token')) ->> 'watchlist_warning',
  'Kendaraan uji', 'The normalized plate displays a watchlist warning');
select is((select count(*) from public.visitor_logs where visitor_name = 'Pengunjung Scanner'), 0::bigint,
  'A preview does not check the guest in');
select set_config('test.gateway_log', public.visitor_check_in(current_setting('test.gateway_token')) ->> 'log_id', true);
select ok(current_setting('test.gateway_log') <> '', 'Confirmation creates a visitor log');
select is(public.visitor_check_in(current_setting('test.gateway_token')) ->> 'log_id',
  current_setting('test.gateway_log'), 'Repeating check-in while the guest is inside returns the existing log');
select is(public.preview_visitor_entry(current_setting('test.gateway_token')) ->> 'action',
  'check_out', 'Scanning an occupied single-use pass offers checkout');
select is((select count(*) from public.list_inside_visitors() where id = current_setting('test.gateway_log')::uuid),
  1::bigint, 'The checked-in guest appears in the inside list');
select public.visitor_check_out(current_setting('test.gateway_log')::uuid);
select is((select count(*) from public.list_inside_visitors() where id = current_setting('test.gateway_log')::uuid),
  0::bigint, 'Checking out removes the guest from the inside list');
select throws_ok(
  $$select public.visitor_check_in(current_setting('test.gateway_token'))$$,
  'P0001', 'visitor_gate.pass_unavailable', 'A completed single-use pass cannot check in again'
);
select tests.clear_auth();
select is((select status::text from public.visitor_logs where id = current_setting('test.gateway_log')::uuid),
  'checked_out', 'Checkout is recorded in the log');
select is((select count(*) from public.notifications where user_id = '11111111-1111-1111-1111-111111111111'
  and data ->> 'visitor_log_id' = current_setting('test.gateway_log')), 1::bigint,
  'The host receives one notification');
select * from finish();
rollback;
