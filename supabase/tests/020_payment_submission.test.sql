begin;
set search_path = public, extensions;
select plan(6);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_unit_a1 uuid;
  v_warga uuid := '11111111-1111-1111-1111-111111111111';
  v_bill_c12 uuid := gen_random_uuid();
  v_bill_a1 uuid := gen_random_uuid();
  v_pay_id uuid := gen_random_uuid();
  v_proof text;
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_unit_a1 from public.units where estate_id = v_estate and label = 'A-1';

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status) values
    (v_bill_c12, v_estate, v_unit_c12, 'ipl', '2026-10-01', 150000, '2026-10-10', 'unpaid'),
    (v_bill_a1, v_estate, v_unit_a1, 'ipl', '2026-10-01', 150000, '2026-10-10', 'unpaid');

  v_proof := v_estate::text || '/' || v_unit_c12::text || '/' || v_pay_id::text || '/proof.jpg';

  perform set_config('test.warga', v_warga::text, true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.unit_a1', v_unit_a1::text, true);
  perform set_config('test.bill_c12', v_bill_c12::text, true);
  perform set_config('test.bill_a1', v_bill_a1::text, true);
  perform set_config('test.pay_id', v_pay_id::text, true);
  perform set_config('test.proof', v_proof, true);
end $$;

-- 1. Resident cannot submit payment for another unit (A-1)
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  $$ select public.submit_payment(
       gen_random_uuid(),
       current_setting('test.unit_a1')::uuid,
       array[current_setting('test.bill_a1')::uuid],
       150000,
       current_date,
       'BCA',
       array['invalid/path.jpg']
     ) $$,
  '42501',
  'common.forbidden',
  'resident cannot submit payment for another unit'
);

-- 2. Resident submits valid transfer payment for C-12
select is(
  public.submit_payment(
    current_setting('test.pay_id')::uuid,
    current_setting('test.unit_c12')::uuid,
    array[current_setting('test.bill_c12')::uuid],
    150000,
    current_date,
    'BRI',
    array[current_setting('test.proof')]
  ),
  current_setting('test.pay_id')::uuid,
  'submit_payment creates pending payment and returns payment_id'
);

-- 3. Idempotent repeat call returns same payment_id without duplicating
select is(
  public.submit_payment(
    current_setting('test.pay_id')::uuid,
    current_setting('test.unit_c12')::uuid,
    array[current_setting('test.bill_c12')::uuid],
    150000,
    current_date,
    'BRI',
    array[current_setting('test.proof')]
  ),
  current_setting('test.pay_id')::uuid,
  'submit_payment is idempotent on repeat p_payment_id'
);

-- 4. Linked bill transitions to pending_verification
select is(
  (select status::text from public.bills where id = current_setting('test.bill_c12')::uuid),
  'pending_verification',
  'selected bill status changes to pending_verification'
);

-- 5. Double-submitting an already pending bill fails with billing.bill_not_payable
select throws_ok(
  $$ select public.submit_payment(
       '22222222-2222-2222-2222-222222222222'::uuid,
       current_setting('test.unit_c12')::uuid,
       array[current_setting('test.bill_c12')::uuid],
       150000,
       current_date,
       'BRI',
       array['00000000-0000-0000-0000-000000000001/' || current_setting('test.unit_c12') || '/22222222-2222-2222-2222-222222222222/p.jpg']
     ) $$,
  'P0001',
  'billing.bill_not_payable',
  'bill already pending_verification cannot be submitted twice'
);

-- 6. Bendahara receives in-app notification
select tests.authenticate_as('11111111-1111-1111-1111-111111111106'::uuid, 'aal1');
select ok(
  exists (
    select 1 from public.notifications
    where user_id = '11111111-1111-1111-1111-111111111106'::uuid
      and category = 'payment'
      and data ->> 'payment_id' = current_setting('test.pay_id')
  ),
  'bendahara receives payment notification'
);

select tests.clear_auth();
select * from finish();
rollback;
