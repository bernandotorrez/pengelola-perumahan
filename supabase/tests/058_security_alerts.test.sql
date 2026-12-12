begin;
set search_path = public, extensions;
select plan(21);

-- Seeded users: 101 super_admin, 102 ketua_rw, 106 bendahara, 111 warga (C-12)
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_bca uuid := '00000000-0000-0000-0000-000000000701';
  v_cat uuid;
  v_unit record;
  v_i integer;
begin
  select id into v_cat from public.cash_categories where estate_id = v_estate and code = 'cleaning';
  select u.id, u.rt_id, u.block_id into v_unit from public.units u where u.estate_id = v_estate and u.label = 'C-12';

  -- 11 successful and 3 failed identity reveals by the ketua_rw
  for v_i in 1..11 loop
    insert into public.sensitive_access_logs (estate_id, actor_id, field, reason_code, success)
    values (v_estate, '11111111-1111-1111-1111-111111111102', 'nik', 'cover_letter', true);
  end loop;
  for v_i in 1..3 loop
    insert into public.sensitive_access_logs (estate_id, actor_id, field, reason_code, success, failure_reason)
    values (v_estate, '11111111-1111-1111-1111-111111111103', 'nik', 'other', false, 'not_in_scope');
  end loop;
  -- 3 failed reveals three days ago (outside a one-day window)
  for v_i in 1..3 loop
    insert into public.sensitive_access_logs (estate_id, actor_id, field, reason_code, success, failure_reason, created_at)
    values (v_estate, '11111111-1111-1111-1111-111111111105', 'kk_number', 'other', false, 'not_in_scope', now() - interval '3 days');
  end loop;
  -- exactly 10 successful reveals is below the threshold
  for v_i in 1..10 loop
    insert into public.sensitive_access_logs (estate_id, actor_id, field, reason_code, success)
    values (v_estate, '11111111-1111-1111-1111-111111111104', 'nik', 'cover_letter', true);
  end loop;

  -- 4 voided cash transactions by the bendahara
  for v_i in 1..4 loop
    insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, description, status, void_reason, voided_by, voided_at)
    values (v_estate, v_bca, v_cat, 'out', 1000 * v_i, current_date, 'Uji void ' || v_i, 'void', 'salah catat', '11111111-1111-1111-1111-111111111106', now());
  end loop;

  -- transfer payment approved by the same account that submitted it
  insert into public.payments (estate_id, unit_id, rt_id, submitted_by, method, amount, proof_paths, status, reviewed_by, reviewed_at)
  values (v_estate, v_unit.id, v_unit.rt_id, '11111111-1111-1111-1111-111111111106', 'transfer', 150000, array['x/y/z.jpg'], 'approved',
    '11111111-1111-1111-1111-111111111106', now());
  -- ...but a payment reviewed by someone else is fine
  insert into public.payments (estate_id, unit_id, rt_id, submitted_by, method, amount, proof_paths, status, reviewed_by, reviewed_at)
  values (v_estate, v_unit.id, v_unit.rt_id, '11111111-1111-1111-1111-111111111111', 'transfer', 150000, array['x/y/z2.jpg'], 'approved',
    '11111111-1111-1111-1111-111111111106', now());

  -- 3 cancelled panic alarms by the same resident
  for v_i in 1..3 loop
    insert into public.panic_events (estate_id, unit_id, block_id, rt_id, triggered_by, status, cancel_window_ends_at, cancelled_at, cancel_reason)
    values (v_estate, v_unit.id, v_unit.block_id, v_unit.rt_id, '11111111-1111-1111-1111-111111111111', 'cancelled',
      now(), now(), 'salah pencet');
  end loop;
end $$;

-- Access
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal1');
select throws_ok($$ select * from public.list_security_alerts() $$, '42501', 'common.forbidden', 'super_admin without MFA is refused');
select tests.authenticate_as('11111111-1111-1111-1111-111111111102', 'aal2');
select throws_ok($$ select * from public.list_security_alerts() $$, '42501', 'common.forbidden', 'ketua_rw cannot read security alerts');
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal2');
select throws_ok($$ select * from public.list_security_alerts() $$, '42501', 'common.forbidden', 'resident cannot read security alerts');

-- Rules
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select is(
  (select event_count from public.list_security_alerts(1) where kind = 'reveal_burst' and actor_id = '11111111-1111-1111-1111-111111111102'),
  11, 'more than 10 successful reveals in a day raises reveal_burst');
select is(
  (select count(*)::int from public.list_security_alerts(1) where kind = 'reveal_burst' and actor_id = '11111111-1111-1111-1111-111111111104'),
  0, 'exactly 10 reveals does not raise an alert');
select is(
  (select event_count from public.list_security_alerts(1) where kind = 'reveal_failed' and actor_id = '11111111-1111-1111-1111-111111111103'),
  3, 'three failed reveals raise reveal_failed');
select is(
  (select event_count from public.list_security_alerts(1) where kind = 'void_burst' and actor_id = '11111111-1111-1111-1111-111111111106'),
  4, 'more than three voids in a day raise void_burst');
select is(
  (select event_count from public.list_security_alerts(1) where kind = 'self_approved_payment'),
  1, 'self-approved transfer payment raises an alert; independently reviewed payments do not');
select is(
  (select event_count from public.list_security_alerts(1) where kind = 'panic_cancel_burst'),
  3, 'three cancelled panic alarms by one user raise panic_cancel_burst');
select is(
  (select severity from public.list_security_alerts(1) where kind = 'reveal_burst'), 'high', 'reveal_burst is high severity');
select is(
  (select actor_name from public.list_security_alerts(1) where kind = 'void_burst'), 'Pak Hendra Bendahara', 'alert carries the actor display name');
select is(
  (select count(*)::int from public.list_security_alerts(1) where alert_key is null), 0, 'every alert has a stable key');

-- Day window: yesterday's activity is outside a one-day window but inside a week
select is(
  (select count(*)::int from public.list_security_alerts(1) where kind = 'reveal_failed' and actor_id = '11111111-1111-1111-1111-111111111105'),
  0, 'old failures are outside the one-day window');
select is(
  (select count(*)::int from public.list_security_alerts(7) where kind = 'reveal_failed' and actor_id = '11111111-1111-1111-1111-111111111105'),
  1, 'but remain visible in the seven-day window');

-- Notification fan-out (cron job body)
select tests.clear_auth();
select cmp_ok(private.run_security_alerts(), '>=', 4, 'run_security_alerts notifies super_admin about open alerts');
select is(
  (select count(*)::int from public.notifications
   where user_id = '11111111-1111-1111-1111-111111111101' and data ->> 'event' = 'security.alert' and link = '/admin/audit'),
  (select count(*)::int from private.compute_security_alerts('00000000-0000-0000-0000-000000000001', 2)),
  'super_admin receives one notification per alert');
select is(
  (select count(*)::int from public.notifications
   where user_id <> '11111111-1111-1111-1111-111111111101' and data ->> 'event' = 'security.alert'),
  0, 'nobody else is notified');
select is(private.run_security_alerts(), 0, 'running again does not duplicate notifications');
select is(
  (select status from public.job_runs where job_name = 'security_alerts' order by id desc limit 1), 'success', 'job run is recorded');
select is(
  (select count(*)::int from cron.job where jobname = 'security_alerts'), 1, 'cron job is scheduled');
select is(
  (select body from public.notifications
   where user_id = '11111111-1111-1111-1111-111111111101' and data ->> 'kind' = 'void_burst' limit 1) like 'Pembatalan transaksi kas berulang: 4 kejadian oleh Pak Hendra Bendahara pada %',
  true, 'notification text is rendered in Indonesian');

select * from finish();
rollback;
