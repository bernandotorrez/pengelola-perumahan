begin;
set search_path = public, extensions;
select plan(22);

-- Where a bill is paid depends on its type (D66, flags per account). Seed: default account 701 (BCA, a payment
-- destination), warga C-12 = ...111, bendahara = ...106. Account B and E take incidental levies; E is also the
-- one-off override of a single levy.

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

-- The accounts a bill may be paid to, preferred first, as a comma separated string of the last id digits.
create or replace function tests.dest160(p_bill uuid) returns text
language sql stable
as $$
  select string_agg(right(cash_account_id::text, 4), ',' order by ord)
  from (
    select d.cash_account_id, row_number() over () as ord
    from public.get_bill_destinations(current_setting('test.c12')::uuid) d where d.bill_id = p_bill
  ) x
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
    ('16000000-0000-4000-8000-0000000000c2', v_estate, 'Iuran Panitia', 30000, '2031-09-01', 'published', '16000000-0000-4000-8000-0000000000e1'),
    ('16000000-0000-4000-8000-0000000000c3', v_estate, 'Iuran Kebersihan', 20000, '2031-10-01', 'published', null),
    ('16000000-0000-4000-8000-0000000000c4', v_estate, 'Iuran Keamanan', 20000, '2031-11-01', 'published', null);

  insert into public.bills (id, estate_id, unit_id, bill_type, period, levy_id, amount, due_date, status) values
    ('16000000-0000-4000-8000-0000000000a1', v_estate, v_c12, 'ipl', '2031-01-01', null, 150000, '2031-01-10', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a2', v_estate, v_c12, 'levy', null, '16000000-0000-4000-8000-0000000000c1', 50000, '2031-08-17', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a3', v_estate, v_c12, 'levy', null, '16000000-0000-4000-8000-0000000000c2', 30000, '2031-09-01', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a4', v_estate, v_a1, 'ipl', '2031-01-01', null, 150000, '2031-01-10', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a5', v_estate, v_c12, 'ipl', '2031-02-01', null, 150000, '2031-02-10', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a6', v_estate, v_c12, 'levy', null, '16000000-0000-4000-8000-0000000000c3', 20000, '2031-10-01', 'unpaid'),
    ('16000000-0000-4000-8000-0000000000a8', v_estate, v_c12, 'levy', null, '16000000-0000-4000-8000-0000000000c4', 20000, '2031-11-01', 'unpaid');

  update public.estate_settings set default_payment_cash_account_id = '00000000-0000-0000-0000-000000000701' where estate_id = v_estate;

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.c12', v_c12::text, true);
  perform set_config('test.a1', v_a1::text, true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
end $$;

-- 1-2. Nothing flagged: every transfer account accepts every bill, and the default account comes first.
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(split_part(tests.dest160('16000000-0000-4000-8000-0000000000a1'), ',', 1), '0701',
  'an IPL bill offers the default account first when nothing is flagged');
select is(split_part(tests.dest160('16000000-0000-4000-8000-0000000000a2'), ',', 1), '0701',
  'a levy bill offers the default account first when nothing is flagged');

-- 3-4. The treasurer flags the accounts: 701 only for IPL, B and E only for incidental levies. An account must keep
-- at least one bill type.
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok($t$ update public.cash_accounts set for_levy = false where id = '00000000-0000-0000-0000-000000000701' $t$,
  'the treasurer can flag an account for IPL only');
select lives_ok($t$ update public.cash_accounts set for_ipl = false where id in
  ('16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000e1') $t$,
  'the treasurer can flag accounts for incidental levies only');
select throws_ok($t$ update public.cash_accounts set for_ipl = false, for_levy = false where id = '16000000-0000-4000-8000-0000000000b1' $t$,
  '23514', null, 'an account cannot be flagged for neither bill type');

-- 6-8. The payment page offers the accounts that match each bill.
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a1'), '0701', 'an IPL bill is paid to the IPL account only');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a2'), '00b1,00e1', 'a levy bill offers every levy account');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a3'), '00e1', 'a levy with its own account is paid to that account alone');

-- 9. An inactive override is skipped, falling back to the levy accounts.
select tests.clear_auth();
update public.cash_accounts set is_active = false where id = '16000000-0000-4000-8000-0000000000e1';
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(tests.dest160('16000000-0000-4000-8000-0000000000a3'), '00b1', 'an inactive account is skipped');

-- 10. A resident only reads the destinations of their own house.
select throws_ok($t$ select * from public.get_bill_destinations(current_setting('test.a1')::uuid) $t$,
  '42501', 'common.forbidden', 'a resident cannot read the destinations of another house');

-- 11-12. IPL and a levy have no account in common: they cannot go in one transfer, and a wrong account is refused.
select throws_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d1',
  array['16000000-0000-4000-8000-0000000000a1','16000000-0000-4000-8000-0000000000a2']::uuid[], 200000) $t$,
  'P0001', 'billing.destination_mismatch', 'IPL and a levy cannot be paid together when no account takes both');
select throws_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d2',
  array['16000000-0000-4000-8000-0000000000a2']::uuid[], 50000, '00000000-0000-0000-0000-000000000701') $t$,
  'P0001', 'billing.destination_mismatch', 'a levy cannot be sent to the IPL account');

-- 13-16. Submitted without an account, the payment lands on the preferred account of its bills.
select lives_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d3', array['16000000-0000-4000-8000-0000000000a1']::uuid[], 150000) $t$,
  'an IPL payment is accepted without naming an account');
select is((select cash_account_id from public.payments where id = '16000000-0000-4000-8000-0000000000d3'),
  '00000000-0000-0000-0000-000000000701'::uuid, 'the IPL payment is recorded on the IPL account');
select lives_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d4', array['16000000-0000-4000-8000-0000000000a2']::uuid[], 50000) $t$,
  'a levy payment is accepted without naming an account');
select is((select cash_account_id from public.payments where id = '16000000-0000-4000-8000-0000000000d4'),
  '16000000-0000-4000-8000-0000000000b1'::uuid, 'the levy payment is recorded on a levy account');

-- 17-18. An account flagged for both takes IPL and a levy in one transfer.
select tests.clear_auth();
update public.cash_accounts set for_levy = true where id = '00000000-0000-0000-0000-000000000701';
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select lives_ok($t$ select tests.sub160('16000000-0000-4000-8000-0000000000d5',
  array['16000000-0000-4000-8000-0000000000a5','16000000-0000-4000-8000-0000000000a6']::uuid[], 170000) $t$,
  'IPL and a levy are accepted together when one account takes both');
select is((select cash_account_id from public.payments where id = '16000000-0000-4000-8000-0000000000d5'),
  '00000000-0000-0000-0000-000000000701'::uuid, 'the mixed payment is recorded on the account that takes both');

-- 19. Nothing flagged for levies at all: every transfer account is offered rather than blocking the payment.
select tests.clear_auth();
update public.cash_accounts set for_levy = false, for_ipl = true where id in
  ('00000000-0000-0000-0000-000000000701', '16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-0000000000e1');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select ok(length(tests.dest160('16000000-0000-4000-8000-0000000000a8')) >= 9, 'with no levy account flagged every transfer account is offered');

-- 20-22. The levy list shows a levy's own account, and a levy cannot point at another estate's account.
select tests.clear_auth();
insert into public.estates (id, name, slug, short_code) values ('16000000-0000-4000-8000-000000000f01', 'Estate Lain', 'lain-160', 'LN160');
insert into public.cash_accounts (id, estate_id, name, type, bank_name, account_number, is_payment_destination, opening_date) values
  ('16000000-0000-4000-8000-0000000000f2', '16000000-0000-4000-8000-000000000f01', 'Rekening Lain', 'bank', 'BCA', '999', true, '2026-01-01');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is((select cash_account_id from public.list_admin_levies() where id = '16000000-0000-4000-8000-0000000000c2'),
  '16000000-0000-4000-8000-0000000000e1'::uuid, 'the admin levy list returns the account of a levy');
select throws_ok($t$ select public.create_levy('Iuran salah', '', 10000, '2031-10-01', null, '16000000-0000-4000-8000-0000000000f2') $t$,
  'P0001', 'common.not_found', 'a levy cannot point at an account of another estate');
select lives_ok($t$ select public.update_finance_settings('{"default_payment_cash_account_id":"16000000-0000-4000-8000-0000000000b1"}'::jsonb) $t$,
  'the main account is still set through the finance settings');

select * from finish();
rollback;
