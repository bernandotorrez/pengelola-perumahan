begin;
set search_path = public, extensions;
select plan(5);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_bca uuid := '00000000-0000-0000-0000-000000000701';
  v_cat_ipl uuid;
  v_cat_clean uuid;
  v_cat_dep_out uuid;
  v_unit_c12 uuid;
  v_pay_id uuid := gen_random_uuid();
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_cat_ipl from public.cash_categories where estate_id = v_estate and code = 'ipl';
  select id into v_cat_clean from public.cash_categories where estate_id = v_estate and code = 'cleaning';
  select id into v_cat_dep_out from public.cash_categories where estate_id = v_estate and code = 'unit_deposit_out';

  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, status)
  values (v_pay_id, v_estate, v_unit_c12, '11111111-1111-1111-1111-111111111111', 'cash', 150000, 'approved');

  insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, description, attachment_paths, payment_id, status, is_reclassification) values
    (v_estate, v_bca, v_cat_ipl, 'in', 150000, current_date, 'Pembayaran IPL Bu Sari C-12', '{}', v_pay_id, 'posted', false),
    (v_estate, v_bca, v_cat_clean, 'out', 400000, current_date, 'Operasional kebersihan', array['est/cash-tx/secret-nota.jpg'], null, 'posted', false),
    (v_estate, v_bca, v_cat_dep_out, 'out', 150000, current_date, 'Reklasifikasi internal deposit', '{}', null, 'posted', true);

  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
end $$;

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');

-- 1. Resident receives balance total matching posted net cash
select is(
  (select coalesce(sum((b ->> 'balance')::bigint), 0)::bigint
   from jsonb_array_elements(public.get_cash_summary((date_trunc('month', current_date))::date, current_date) -> 'balances') as b),
  (25000000 + 2500000 + 150000 - 400000 - 150000)::bigint,
  'get_cash_summary computes accurate active balances'
);

-- 2. Reclassification transaction is excluded from expenses list
select is(
  (select jsonb_array_length(public.get_cash_summary((date_trunc('month', current_date))::date, current_date) -> 'expenses')),
  1,
  'get_cash_summary excludes reclassification rows from expenses'
);

-- 3. Expenses omit attachment_paths (secret-nota.jpg not leaked)
select is(
  (position('secret-nota.jpg' in (public.get_cash_summary((date_trunc('month', current_date))::date, current_date) -> 'expenses')::text)),
  0,
  'get_cash_summary omits receipt attachment paths'
);

-- 4. Summary omits payer names from incoming transactions
select is(
  (position('Bu Sari' in (public.get_cash_summary((date_trunc('month', current_date))::date, current_date))::text)),
  0,
  'get_cash_summary never exposes individual payer names'
);

select tests.authenticate_as('11111111-1111-1111-1111-111111111112', 'aal1');
select throws_ok(
  $$select public.get_cash_summary(current_date, current_date)$$,
  '42501', 'common.forbidden', 'Applicants waiting for verification cannot read the cash summary'
);

select tests.clear_auth();
select * from finish();
rollback;
