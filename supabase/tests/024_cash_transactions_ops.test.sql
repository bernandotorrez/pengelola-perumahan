begin;
set search_path = public, extensions;
select plan(7);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_bca uuid := '00000000-0000-0000-0000-000000000701';
  v_tunai uuid := '00000000-0000-0000-0000-000000000702';
  v_cat_clean uuid;
  v_cat_maint uuid;
  v_cat_ipl uuid;
  v_pay_id uuid := gen_random_uuid();
  v_unit_c12 uuid;
  v_tx_pay uuid := gen_random_uuid();
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_cat_clean from public.cash_categories where estate_id = v_estate and code = 'cleaning';
  select id into v_cat_maint from public.cash_categories where estate_id = v_estate and code = 'maintenance';
  select id into v_cat_ipl from public.cash_categories where estate_id = v_estate and code = 'ipl';

  insert into public.payments (id, estate_id, unit_id, method, amount, status)
  values (v_pay_id, v_estate, v_unit_c12, 'cash', 150000, 'approved');
  insert into public.cash_transactions (id, estate_id, cash_account_id, category_id, direction, amount, trx_date, description, payment_id, status)
  values (v_tx_pay, v_estate, v_bca, v_cat_ipl, 'in', 150000, current_date, 'Paid IPL', v_pay_id, 'posted');

  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bca', v_bca::text, true);
  perform set_config('test.tunai', v_tunai::text, true);
  perform set_config('test.cat_clean', v_cat_clean::text, true);
  perform set_config('test.cat_maint', v_cat_maint::text, true);
  perform set_config('test.tx_pay', v_tx_pay::text, true);
end $$;

-- 1. Small expense posts immediately
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
do $$
declare v_small uuid; v_large uuid;
begin
  v_small := public.record_cash_transaction(
    current_setting('test.tunai')::uuid,
    current_setting('test.cat_clean')::uuid,
    'out', 350000, current_date, 'Beli sapu & plastik sampah'
  );
  v_large := public.record_cash_transaction(
    current_setting('test.bca')::uuid,
    current_setting('test.cat_maint')::uuid,
    'out', 2500000, current_date, 'Perbaikan pompa air utama'
  );
  perform set_config('test.tx_small', v_small::text, true);
  perform set_config('test.tx_large', v_large::text, true);
end $$;

select is(
  (select status::text from public.cash_transactions where id = current_setting('test.tx_small')::uuid),
  'posted',
  'expense below threshold posts immediately'
);

-- 2. Expense >= threshold enters pending_approval and notifies ketua_rw
select is(
  (select status::text from public.cash_transactions where id = current_setting('test.tx_large')::uuid),
  'pending_approval',
  'expense >= threshold requires ketua_rw approval'
);

-- 3. Voiding payment-linked cash_transaction directly is blocked (must use void_receipt)
select throws_ok(
  $$ select public.void_cash_transaction(current_setting('test.tx_pay')::uuid, 'Salah') $$,
  'P0001',
  'finance.use_void_receipt',
  'void_cash_transaction blocks payment-linked rows'
);

-- 4. Ketua RW approves pending_approval expense
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_cash_transaction(current_setting('test.tx_large')::uuid, 'OK');
select is(
  (select status::text from public.cash_transactions where id = current_setting('test.tx_large')::uuid),
  'posted',
  'ketua_rw approves pending high-value expense'
);

-- 5. Bendahara voids manual expense
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.void_cash_transaction(current_setting('test.tx_small')::uuid, 'Salah nominal nota');
select is(
  (select status::text from public.cash_transactions where id = current_setting('test.tx_small')::uuid),
  'void',
  'void_cash_transaction marks manual tx as void'
);

-- 6 & 7. transfer_between_cash_accounts creates paired out/in and preserves total estate balance
select public.transfer_between_cash_accounts(
  current_setting('test.bca')::uuid,
  current_setting('test.tunai')::uuid,
  1000000,
  current_date,
  'Isi kas tunai bendahara'
);
select is(
  (select balance from public.v_cash_balances where cash_account_id = current_setting('test.tunai')::uuid),
  3500000::bigint,
  'destination cash account balance increases by transfer amount'
);
select is(
  (select sum(balance)::bigint from public.v_cash_balances),
  (25000000 + 2500000 + 150000 - 2500000)::bigint,
  'total estate balance preserved across inter-account transfer and voided small expense'
);

select tests.clear_auth();
select * from finish();
rollback;
