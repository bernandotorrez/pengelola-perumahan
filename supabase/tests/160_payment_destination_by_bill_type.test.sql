begin;
set search_path = public, extensions;
select plan(17);

-- Where a bill is paid depends on its type (D66). Seed: default account 701 (BCA, a payment destination), warga
-- C-12 = ...111, bendahara = ...106. Account B takes incidental levies; account E is a one-off override.

create or replace function tests.sub160(p_pay uuid, p_bills uuid[], p_amount bigint, p_account uuid default null)
returns uuid
language sql
as $$
  select public.submit_payment(
    p_pay,
    current_setting('test.c12')::uuid,
    p_bills,
    p_amount,
    current_date,
    null,
    array[current_setting('test.estate') || '/' || current_setting('test.c12') || '/' || p_pay::text || '/proof.jpg'],
    p_account
  )
$$;
grant execute on function tests.sub160(uuid, uuid[], bigint, uuid) to authenticated;

create or replace function tests.dest160(p_bill uuid) returns uuid
language sql stable
as $$
  select cash_account_id from public.get_bill_destinations(current_setting('test.c12')::uuid) where bill_id = p_bill
$$;
grant execute on function tests.dest160(uuid) to authenticated;

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_c12 uuid;
  v_a1 uuid;
begin
  select id into v_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_a1 from public.units where estate_id = v_estate and label = 'A-1';

  insert into public.cash_accounts (id, estate_id, name, type, bank_name, account_number, account_holder, is_payment_destination, opening_date) values
    ('16000000-0000-4000-8000-0000000000b1', v_estate, 'Rekening Insidental', 'bank', 'BRI', '1100220033', 'Paguyuban', true, '2026-01-01'),
    ('16000000-0000-4000-8000-0000000000e1', v_estate, 'Rekening Panitia', 'bank', 'BNI', '5500660077', 'Panitia', true, '2026-01-01');

  insert into public.levies (id, estate_id, name, amount, due_date, status, cash_account_id) values
    ('16000000-0000-4000-8000-0000000000c1', v_estate, 'Iuran 17 Agustus', 50000, '2031-08-17', 'published', null),
    ('16000000-0000-4000-8000-0000000000c2', v_estate, 'Iuran Panitia', 30000, '2031-09-01', 'published', '16000000-0000-4000-8000-0000000000e1');

  insert into public.bills (id, estate_id, unit_id, bill_type, period, levy_id, amount, due_date, status) values
    ('16000000-0000-4000-8000-0000000000a1', v_estate, v_c12, 'ipl', '2031-01-01', null, 150000, '2031-01-10', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a2', v_estate, v_c12, 'levy', null, '16000000-0000-4000-8000-0000000000c1', 50000, '2031-08-17', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a3', v_estate, v_c12, 'levy', null, '16000000-0000-4000-8000-0000000000c2', 30000, '2031-09-01', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a4', v_estate, v_a1, 'ipl', '2031-01-01', null, 150000, '2031-01-10', 'unpaid');

  update public.estate_settings set default_payment_cash_account_id = '00000000-0000-0000-0000-000000000701',
    ipl_payment_cash_account_id = null, levy_payment_cash_account_id = null where estate_id = v_estate;

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.c12', v_c12::text, true);
  perform set_config('test.a1', v_a1::text, true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
end $$;

-- 1-2. Nothing configured: every bill goes to the default account, as before this feature.
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a1'), '00000000-0000-0000-0000-000000000701'::uuid,
  'an IPL bill goes to the default account when no mapping is set');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a2'), '00000000-0000-0000-0000-000000000701'::uuid,
  'a levy bill goes to the default account when no mapping is set');

-- 3-4. The treasurer maps incidental levies to account B.
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok($t$ select public.update_finance_settings('{"levy_payment_cash_account_id":"16000000-0000-4000-8000-0000000000b1"}'::jsonb) $t$,
  'the treasurer can set the account for incidental levies');
select throws_ok($t$ select public.update_finance_settings('{"ipl_payment_cash_account_id":"00000000-0000-0000-0000-000000000702"}'::jsonb) $t$,
  'P0001', 'common.not_found', 'an account residents cannot transfer to is refused as an IPL destination');

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a2'), '16000000-0000-4000-8000-0000000000b1'::uuid,
  'a levy bill now goes to the levy account');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a1'), '00000000-0000-0000-0000-000000000701'::uuid,
  'the IPL bill still goes to the default account');
-- 7. A levy with its own account beats the estate-wide levy account.
select is(tests.dest160('16000000-0000-4000-8000-0000000000a3'), '16000000-0000-4000-8000-0000000000e1'::uuid,
  'a levy with its own account is paid to that account');

-- 8. An inactive override is skipped, falling back to the levy account.
select tests.clear_auth();
update public.cash_accounts set is_active = false where id = '16000000-0000-4000-8000-0000000000e1';
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a3'), '16000000-0000-4000-8000-0000000000b1'::uuid,
  'an inactive account is skipped and the next rule applies');

-- 9. A resident only reads the destinations of their own house.
select throws_ok($t$ select * from public.get_bill_destinations(current_setting('test.a1')::uuid) $t$,
  '42501', 'common.forbidden', 'a resident cannot read the destinations of another house');

-- 10-11. One transfer, one account: IPL and levy together are refused, and so is a wrong explicit account.
select throws_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d1',
  array['16000000-0000-4000-8000-0000000000a1','16000000-0000-4000-8000-0000000000a2']::uuid[], 200000) $t$,
  'P0001', 'billing.destination_mismatch', 'bills paid to different accounts cannot go in one transfer');
select throws_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d2',
  array['16000000-0000-4000-8000-0000000000a2']::uuid[], 50000, '00000000-0000-0000-0000-000000000701') $t$,
  'P0001', 'billing.destination_mismatch', 'a levy cannot be sent to the IPL account');

-- 12-15. Submitted without an account, the payment lands on the account of its bills.
select lives_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d3', array['16000000-0000-4000-8000-0000000000a1']::uuid[], 150000) $t$,
  'an IPL payment is accepted without naming an account');
select is((select cash_account_id from public.payments where id = '16000000-0000-4000-8000-0000000000d3'),
  '00000000-0000-0000-0000-000000000701'::uuid, 'the IPL payment is recorded on the default account');
select lives_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d4', array['16000000-0000-4000-8000-0000000000a2']::uuid[], 50000) $t$,
  'a levy payment is accepted without naming an account');
select is((select cash_account_id from public.payments where id = '16000000-0000-4000-8000-0000000000d4'),
  '16000000-0000-4000-8000-0000000000b1'::uuid, 'the levy payment is recorded on the levy account');

-- 16-17. The levy list shows a levy's own account, and a levy cannot point at another estate's account.
select tests.clear_auth();
insert into public.estates (id, name, slug, short_code) values ('16000000-0000-4000-8000-000000000f01', 'Estate Lain', 'lain-160', 'LN160');
insert into public.cash_accounts (id, estate_id, name, type, bank_name, account_number, is_payment_destination, opening_date) values
  ('16000000-0000-4000-8000-0000000000f2', '16000000-0000-4000-8000-000000000f01', 'Rekening Lain', 'bank', 'BCA', '999', true, '2026-01-01');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is((select cash_account_id from public.list_admin_levies() where id = '16000000-0000-4000-8000-0000000000c2'),
  '16000000-0000-4000-8000-0000000000e1'::uuid, 'the admin levy list returns the account of a levy');
select throws_ok($t$ select public.create_levy('Iuran salah', '', 10000, '2031-10-01', null, '16000000-0000-4000-8000-0000000000f2') $t$,
  'P0001', 'common.not_found', 'a levy cannot point at an account of another estate');

select * from finish();
rollback;
