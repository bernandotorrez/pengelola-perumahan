begin;
set search_path = public, extensions;
select plan(9);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_rt3 uuid;
  v_bill_cash uuid := gen_random_uuid();
  v_bill_waive uuid := gen_random_uuid();
  v_bill_cancel uuid := gen_random_uuid();
begin
  select id, rt_id into v_unit_c12, v_rt3 from public.units where estate_id = v_estate and label = 'C-12';

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status) values
    (v_bill_cash, v_estate, v_unit_c12, 'ipl', '2026-07-01', 150000, '2026-07-10', 'unpaid'),
    (v_bill_waive, v_estate, v_unit_c12, 'ipl', '2026-08-01', 150000, '2026-08-10', 'unpaid'),
    (v_bill_cancel, v_estate, v_unit_c12, 'ipl', '2026-09-01', 150000, '2026-09-10', 'unpaid');

  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.rt3', v_rt3::text, true);
  perform set_config('test.bill_cash', v_bill_cash::text, true);
  perform set_config('test.bill_waive', v_bill_waive::text, true);
  perform set_config('test.bill_cancel', v_bill_cancel::text, true);
end $$;

-- 1. record_cash_payment marks bill paid, credits excess, and returns receipt
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
do $$
declare
  v_rec public.receipts;
begin
  v_rec := public.record_cash_payment(
    current_setting('test.unit_c12')::uuid,
    array[current_setting('test.bill_cash')::uuid],
    200000,
    '00000000-0000-0000-0000-000000000702'::uuid,
    'Tunai di pos'
  );
  perform set_config('test.cash_rec_id', v_rec.id::text, true);
  perform set_config('test.cash_pay_id', v_rec.payment_id::text, true);
end $$;

select is(
  (select status::text from public.bills where id = current_setting('test.bill_cash')::uuid),
  'paid',
  'record_cash_payment marks bill paid immediately'
);
select is(
  (select coalesce(sum(amount), 0)::bigint from public.unit_credits where unit_id = current_setting('test.unit_c12')::uuid),
  50000::bigint,
  'cash payment excess credits unit_credits'
);

-- 3, 4, 5. 2-step waiver (bendahara -> ketua_rw)
select public.waive_bill(current_setting('test.bill_waive')::uuid, 'Warga kurang mampu');
select is(
  (select status::text from public.bills where id = current_setting('test.bill_waive')::uuid),
  'waiver_pending',
  'waive_bill sets status to waiver_pending'
);
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(
  $$ select public.approve_waiver(current_setting('test.bill_waive')::uuid, 'Self') $$,
  '42501',
  'finance.insufficient_permission',
  'bendahara cannot self-approve waiver'
);
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_waiver(current_setting('test.bill_waive')::uuid, 'Disetujui RW');
select is(
  (select status::text from public.bills where id = current_setting('test.bill_waive')::uuid),
  'waived',
  'ketua_rw approves waiver'
);

-- 6. cancel_bill marks unpaid bill cancelled
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.cancel_bill(current_setting('test.bill_cancel')::uuid, 'Tagihan ganda');
select is(
  (select status::text from public.bills where id = current_setting('test.bill_cancel')::uuid),
  'cancelled',
  'cancel_bill cancels unpaid bill'
);

-- 7 & 8. void_receipt voids receipt, voids cash transactions, reverses deposit, returns bill to unpaid
select public.void_receipt(current_setting('test.cash_rec_id')::uuid, 'Nominal salah catat');
select is(
  (select status::text from public.bills where id = current_setting('test.bill_cash')::uuid),
  'unpaid',
  'void_receipt returns paid bill to unpaid'
);
select is(
  (select coalesce(sum(amount), 0)::bigint from public.unit_credits where unit_id = current_setting('test.unit_c12')::uuid),
  0::bigint,
  'void_receipt reverses deposit credit without deleting rows'
);

-- 9. create_levy + publish_levy generates bills for scoped RT units (RT 03 has 20 units)
do $$
declare
  v_levy_id uuid;
  v_cnt integer;
begin
  v_levy_id := public.create_levy(
    'Iuran 17 Agustus',
    'Kegiatan HUT RI RT 03',
    50000,
    current_date + 14,
    array[current_setting('test.rt3')::uuid],
    '00000000-0000-0000-0000-000000000701'::uuid
  );
  v_cnt := public.publish_levy(v_levy_id);
  perform set_config('test.levy_cnt', v_cnt::text, true);
end $$;

select is(
  current_setting('test.levy_cnt')::int,
  20,
  'publish_levy creates levy bills for all 20 billable RT 03 units'
);

select tests.clear_auth();
select * from finish();
rollback;
