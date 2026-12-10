begin;
set search_path = public, extensions;
select plan(4);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_unit_a1 uuid;
  v_warga uuid := '11111111-1111-1111-1111-111111111111';
  v_bill_id uuid := gen_random_uuid();
  v_pay_id uuid := gen_random_uuid();
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_unit_a1 from public.units where estate_id = v_estate and label = 'A-1';

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status)
  values (v_bill_id, v_estate, v_unit_c12, 'ipl', '2026-12-01', 150000, '2026-12-10', 'pending_verification');

  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, proof_paths, status)
  values (v_pay_id, v_estate, v_unit_c12, v_warga, 'transfer', 150000, array['est/unit/pay/file.jpg'], 'pending');

  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
  values (v_estate, v_pay_id, v_bill_id, 150000);

  insert into public.unit_credits (estate_id, unit_id, amount, note)
  values (v_estate, v_unit_c12, 25000, 'Sisa kode unik');

  perform set_config('test.warga', v_warga::text, true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.unit_a1', v_unit_a1::text, true);
  perform set_config('test.bill_id', v_bill_id::text, true);
  perform set_config('test.pay_id', v_pay_id::text, true);
end $$;

-- 1. Cross-unit resident cannot inspect another unit balance
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  $$ select public.get_unit_balance(current_setting('test.unit_a1')::uuid) $$,
  '42501',
  'common.forbidden',
  'resident cannot query balance of another unit'
);

-- 2. Owner/occupant reads own pending_total and credit_balance
select is(
  (public.get_unit_balance(current_setting('test.unit_c12')::uuid) ->> 'credit_balance')::bigint,
  25000::bigint,
  'get_unit_balance returns deposit credit balance'
);

-- 3 & 4. Submitter cancels pending payment and bill returns to unpaid
select public.cancel_payment(current_setting('test.pay_id')::uuid);
select is(
  (select status::text from public.payments where id = current_setting('test.pay_id')::uuid),
  'cancelled',
  'cancel_payment sets payment status to cancelled'
);
select is(
  (select status::text from public.bills where id = current_setting('test.bill_id')::uuid),
  'unpaid',
  'cancel_payment restores linked bill back to unpaid'
);

select tests.clear_auth();
select * from finish();
rollback;
