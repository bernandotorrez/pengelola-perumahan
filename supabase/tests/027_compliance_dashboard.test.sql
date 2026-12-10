begin;
set search_path = public, extensions;
select plan(10);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_unit_a1 uuid;
  v_rt3 uuid;
  v_block uuid;
  v_period date := date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date;
begin
  select id, rt_id, block_id into v_unit_c12, v_rt3, v_block from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_unit_a1 from public.units where estate_id = v_estate and label = 'A-1';

  perform tests.authenticate_as('11111111-1111-1111-1111-111111111106'::uuid, 'aal2');
  perform public.generate_monthly_bills(v_estate, v_period);

  -- Mark A-1 bill paid, keep C-12 unpaid
  set local role postgres;
  update public.bills set status = 'paid', paid_at = now()
  where unit_id = v_unit_a1 and period = v_period;

  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rt1_head', '11111111-1111-1111-1111-111111111103', true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.rt3', v_rt3::text, true);
  perform set_config('test.block_c', v_block::text, true);
  perform set_config('test.period', v_period::text, true);
end $$;

-- 1. Bendahara sees all 60 units (1 paid, 59 unpaid)
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  (public.get_compliance_dashboard(current_setting('test.period')::date) -> 'kpi' ->> 'paid_units')::int,
  1,
  'get_compliance_dashboard accurately counts paid units across estate'
);

select ok(
  (public.get_compliance_dashboard(current_setting('test.period')::date) -> 'trend_12m' -> 11 ->> 'collected_amount')::bigint > 0,
  'Trend reports the collected amount along with the payment rate'
);
select is(
  (public.get_compliance_dashboard(current_setting('test.period')::date, null, current_setting('test.block_c')::uuid)
   -> 'per_rt' -> 0 ->> 'unpaid_units')::int,
  10, 'The RT summary applies the block filter'
);
select is(
  (public.get_compliance_dashboard(current_setting('test.period')::date, null, current_setting('test.block_c')::uuid)
   -> 'per_block' -> 0 ->> 'unpaid_units')::int,
  10, 'The block summary includes unpaid counts'
);
select ok(
  public.get_compliance_dashboard(current_setting('test.period')::date) -> 'kpi' ? 'pending_payments',
  'Dashboard includes the pending payment queue count'
);

-- 2 & 3. Ketua RT01 arrears list is scoped to RT01 only (19 unpaid) and cannot query RT03
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select is(
  jsonb_array_length(public.get_arrears(1, null, 100, null)),
  19,
  'ketua_rt01 arrears query sees only own RT units'
);
select throws_ok(
  $$ select public.get_arrears(1, current_setting('test.rt3')::uuid, 100, null) $$,
  '42501',
  'common.forbidden',
  'ketua_rt01 blocked from querying RT03 arrears'
);

-- 4. Ketua RT01 cannot send reminders to RT03 unit C-12
select throws_ok(
  $$ select public.send_payment_reminders(array[current_setting('test.unit_c12')::uuid]) $$,
  '42501',
  'common.forbidden',
  'ketua_rt01 blocked from reminding RT03 unit'
);

-- 5 & 6. Bendahara sends reminder to C-12 (returns 1), repeat within 3 days skipped (returns 0)
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  public.send_payment_reminders(array[current_setting('test.unit_c12')::uuid]),
  1,
  'send_payment_reminders dispatches notification to unpaid C-12'
);
select is(
  public.send_payment_reminders(array[current_setting('test.unit_c12')::uuid]),
  0,
  'send_payment_reminders enforces 3-day per-unit cooldown'
);

select tests.clear_auth();
select * from finish();
rollback;
