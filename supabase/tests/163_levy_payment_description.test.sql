begin;
set search_path = public, extensions;
select plan(6);

-- The cash book names an incidental levy payment after the levy instead of "LEVY".
-- Seed: warga C-12 = ...111, bendahara = ...106, default account 701.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit uuid;
  v_bend uuid := '11111111-1111-1111-1111-111111111106';
  v_warga uuid := '11111111-1111-1111-1111-111111111111';
  v_pay uuid := '16300000-0000-4000-8000-0000000000d1';
begin
  select id into v_unit from public.units where estate_id = v_estate and label = 'C-12';

  insert into public.levies (id, estate_id, name, amount, due_date, status) values
    ('16300000-0000-4000-8000-0000000000c1', v_estate, 'Iuran 17 Agustus', 50000, '2031-08-17', 'published'),
    ('16300000-0000-4000-8000-0000000000c2', v_estate, 'Iuran Kebersihan', 20000, '2031-10-01', 'published'),
    ('16300000-0000-4000-8000-0000000000c3', v_estate, 'Iuran Tunai', 30000, '2031-11-01', 'published');
  insert into public.bills (id, estate_id, unit_id, bill_type, period, levy_id, amount, due_date, status) values
    ('16300000-0000-4000-8000-0000000000a1', v_estate, v_unit, 'ipl', '2031-01-01', null, 150000, '2031-01-10', 'pending_verification'),
    ('16300000-0000-4000-8000-0000000000a2', v_estate, v_unit, 'levy', null, '16300000-0000-4000-8000-0000000000c1', 50000, '2031-08-17', 'pending_verification'),
    ('16300000-0000-4000-8000-0000000000a3', v_estate, v_unit, 'levy', null, '16300000-0000-4000-8000-0000000000c2', 20000, '2031-10-01', 'pending_verification'),
    ('16300000-0000-4000-8000-0000000000a4', v_estate, v_unit, 'levy', null, '16300000-0000-4000-8000-0000000000c3', 30000, '2031-11-01', 'unpaid');
  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, transfer_date, proof_paths, cash_account_id, status)
  values (v_pay, v_estate, v_unit, v_warga, 'transfer', 220000, current_date, array['e/u/p/1.jpg'], '00000000-0000-0000-0000-000000000701', 'pending');
  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount) values
    (v_estate, v_pay, '16300000-0000-4000-8000-0000000000a1', 150000),
    (v_estate, v_pay, '16300000-0000-4000-8000-0000000000a2', 50000),
    (v_estate, v_pay, '16300000-0000-4000-8000-0000000000a3', 20000);

  perform set_config('test.unit', v_unit::text, true);
  perform set_config('test.bend', v_bend::text, true);
end $$;

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok($t$ select public.approve_payment('16300000-0000-4000-8000-0000000000d1') $t$, 'the payment is approved');
select tests.clear_auth();

select is((select description from public.cash_transactions
  where payment_id = '16300000-0000-4000-8000-0000000000d1' and amount = 70000),
  'Pembayaran Iuran Insidental: Iuran 17 Agustus, Iuran Kebersihan rumah C-12',
  'an approved transfer names the levies instead of LEVY');
select is((select description from public.cash_transactions
  where payment_id = '16300000-0000-4000-8000-0000000000d1' and amount = 150000),
  'Pembayaran IPL rumah C-12', 'IPL keeps its wording');
select is((select count(*)::int from public.cash_transactions where description like '%LEVY%'
  and payment_id = '16300000-0000-4000-8000-0000000000d1'), 0, 'no LEVY label is left');

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok($t$ select public.record_cash_payment(current_setting('test.unit')::uuid,
  array['16300000-0000-4000-8000-0000000000a4']::uuid[], 30000, '00000000-0000-0000-0000-000000000702'::uuid, 'Tunai') $t$,
  'the treasurer records a cash payment for a levy');
select tests.clear_auth();
select ok(exists (select 1 from public.cash_transactions
  where description = 'Pembayaran tunai Iuran Insidental: Iuran Tunai rumah C-12'), 'a cash payment names the levy too');

select * from finish();
rollback;
