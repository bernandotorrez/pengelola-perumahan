begin;
set search_path = public, extensions;
select plan(13);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_unit_a1 uuid;
  v_rt1 uuid;
  v_rt3 uuid;
  v_cash_bca uuid := '00000000-0000-0000-0000-000000000701';
  v_cat_ipl uuid;
  v_cat_maint uuid;
  v_tenant_a1 uuid;
  v_owner_c12 uuid;
  v_hh_a1 uuid := gen_random_uuid();
  v_res_a1 uuid := gen_random_uuid();
  v_bill_pre_move uuid := gen_random_uuid();
  v_bill_post_move uuid := gen_random_uuid();
  v_bill_c12 uuid := gen_random_uuid();
  v_pay_pre uuid := gen_random_uuid();
  v_pay_post uuid := gen_random_uuid();
  v_rec_post uuid := gen_random_uuid();
  v_tx_open uuid := gen_random_uuid();
  v_tx_closed uuid := gen_random_uuid();
begin
  select id, rt_id into v_unit_c12, v_rt3 from public.units where estate_id = v_estate and label = 'C-12';
  select id, rt_id into v_unit_a1, v_rt1 from public.units where estate_id = v_estate and label = 'A-1';
  select id into v_cat_ipl from public.cash_categories where estate_id = v_estate and code = 'ipl';
  select id into v_cat_maint from public.cash_categories where estate_id = v_estate and code = 'maintenance';

  -- Occupant moved into A-1 on 2026-06-01
  v_tenant_a1 := tests.create_user('fin-tenant-a1@kir2.test', v_estate);
  v_owner_c12 := tests.create_user('fin-owner-c12@kir2.test', v_estate);

  insert into public.households (id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by, verified_at)
  values (v_hh_a1, v_estate, v_unit_a1, v_rt1, 'verified', 'tenant', '2026-06-01', v_tenant_a1, now());
  insert into public.residents (id, estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, gender, birth_date, residency_status, is_active)
  values (v_res_a1, v_estate, v_hh_a1, v_unit_a1, v_rt1, v_tenant_a1, 'Penyewa A1', 'head', 'male', '1990-01-01', 'contract', true);
  update public.households set head_resident_id = v_res_a1 where id = v_hh_a1;

  -- Non-resident landlord on C-12
  insert into public.unit_owners (estate_id, unit_id, full_name, user_id)
  values (v_estate, v_unit_c12, 'Pemilik C12', v_owner_c12);

  -- Pre-move-in bill (2026-03-01) and post-move-in bill (2026-07-01) on A-1, plus C-12 bill
  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status, created_at) values
    (v_bill_pre_move, v_estate, v_unit_a1, 'ipl', '2026-03-01', 150000, '2026-03-10', 'paid', '2026-03-01T01:00:00Z'),
    (v_bill_post_move, v_estate, v_unit_a1, 'ipl', '2026-07-01', 150000, '2026-07-10', 'unpaid', '2026-07-01T01:00:00Z'),
    (v_bill_c12, v_estate, v_unit_c12, 'ipl', '2026-05-01', 150000, '2026-05-10', 'unpaid', '2026-05-01T01:00:00Z');

  insert into public.payments (id, estate_id, unit_id, method, amount, status, created_at) values
    (v_pay_pre, v_estate, v_unit_a1, 'cash', 150000, 'approved', '2026-03-05T02:00:00Z'),
    (v_pay_post, v_estate, v_unit_a1, 'cash', 150000, 'approved', '2026-07-05T02:00:00Z');

  insert into public.receipts (id, estate_id, payment_id, unit_id, number, public_code, issued_at, snapshot)
  values (
    v_rec_post, v_estate, v_pay_post, v_unit_a1,
    'KIR2/IPL/2026/07/99999', 'TESTCODE99', '2026-07-05T02:00:00Z',
    jsonb_build_object('total', 150000)
  );

  insert into public.cash_transactions (id, estate_id, cash_account_id, category_id, direction, amount, trx_date, description, status) values
    (v_tx_open, v_estate, v_cash_bca, v_cat_maint, 'out', 500000, '2026-04-15', 'Lampu taman', 'posted'),
    (v_tx_closed, v_estate, v_cash_bca, v_cat_ipl, 'in', 150000, '2026-02-15', 'Setoran Februari', 'posted');

  insert into public.finance_periods (estate_id, period, closed_by, summary)
  values (v_estate, '2026-02-01', '11111111-1111-1111-1111-111111111106', '{}'::jsonb);

  perform set_config('test.tenant_a1', v_tenant_a1::text, true);
  perform set_config('test.owner_c12', v_owner_c12::text, true);
  perform set_config('test.bill_pre_move', v_bill_pre_move::text, true);
  perform set_config('test.bill_post_move', v_bill_post_move::text, true);
  perform set_config('test.bill_c12', v_bill_c12::text, true);
  perform set_config('test.pay_pre', v_pay_pre::text, true);
  perform set_config('test.rec_post', v_rec_post::text, true);
  perform set_config('test.tx_open', v_tx_open::text, true);
  perform set_config('test.tx_closed', v_tx_closed::text, true);
  perform set_config('test.cash_bca', v_cash_bca::text, true);
  perform set_config('test.cat_maint', v_cat_maint::text, true);
end $$;

-- 1. All public tables still have RLS enabled (regression guard)
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'every public table including finance tables has RLS enabled'
);

-- 2 & 3. A-1 occupant sees post-move-in bill & DOES NOT see pre-move-in bill or payment
select tests.authenticate_as(current_setting('test.tenant_a1')::uuid, 'aal1');
select is(
  (select count(*)::int from public.bills where id in (current_setting('test.bill_pre_move')::uuid, current_setting('test.bill_post_move')::uuid)),
  1,
  'occupant sees post-move-in bill and cannot see pre-move-in bill'
);
select is(
  (select count(*)::int from public.payments where id = current_setting('test.pay_pre')::uuid),
  0,
  'occupant cannot see payment recorded before move_in_date'
);

-- 4. Resident cannot read C-12 bill or direct cash_transactions
select is(
  (select count(*)::int from public.bills where id = current_setting('test.bill_c12')::uuid),
  0,
  'occupant cannot see another unit bill'
);
select is(
  (select count(*)::int from public.cash_transactions),
  0,
  'resident has zero direct SELECT visibility on cash_transactions'
);

-- 5. Non-resident unit_owner sees owned unit C-12 bill
select tests.authenticate_as(current_setting('test.owner_c12')::uuid, 'aal1');
select is(
  (select count(*)::int from public.bills where id = current_setting('test.bill_c12')::uuid),
  1,
  'non-resident unit owner sees owned unit bill'
);

-- 6. RT01 ketua_rt sees A-1 bill but NOT C-12 (RT03) bill
select tests.authenticate_as('11111111-1111-1111-1111-111111111103'::uuid, 'aal2');
select is(
  (select count(*)::int from public.bills where id in (current_setting('test.bill_post_move')::uuid, current_setting('test.bill_c12')::uuid)),
  1,
  'ketua_rt only sees bills within own RT'
);

-- 8. Bendahara sees v_cash_balances accurately (25,000,000 + 150,000 - 500,000 = 24,650,000) & cannot DELETE
select tests.authenticate_as('11111111-1111-1111-1111-111111111106'::uuid, 'aal2');
select is(
  (select balance from public.v_cash_balances where cash_account_id = current_setting('test.cash_bca')::uuid),
  24650000::bigint,
  'v_cash_balances computes opening + posted in - posted out accurately'
);
select throws_ok(
  $$ delete from public.bills where id = current_setting('test.bill_post_move')::uuid $$,
  '42501',
  null,
  'authenticated role does not have DELETE privilege on bills'
);

-- 9-11. Superuser/trigger checks: prevent_delete, receipts immutable & closed_period_guard
select tests.clear_auth();
select throws_ok(
  $$ delete from public.bills where id = current_setting('test.bill_post_move')::uuid $$,
  'P0001',
  'delete_not_allowed',
  'prevent_delete trigger blocks DELETE on bills'
);
select throws_ok(
  $$ update public.receipts set number = 'TAMPERED' where id = current_setting('test.rec_post')::uuid $$,
  'P0001',
  'receipts.immutable',
  'receipts_immutable blocks altering immutable columns'
);
select throws_ok(
  $$ insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, description)
     values ('00000000-0000-0000-0000-000000000001', current_setting('test.cash_bca')::uuid, current_setting('test.cat_maint')::uuid, 'out', 100000, '2026-02-20', 'Backdated closed month') $$,
  'P0001',
  'billing.period_closed',
  'closed_period_guard blocks insert in closed period'
);

-- 11. System cash category cannot be deleted
select throws_ok(
  $$ delete from public.cash_categories where estate_id = '00000000-0000-0000-0000-000000000001' and code = 'ipl' $$,
  'P0001',
  'finance.system_category_protected',
  'system cash category cannot be deleted'
);

select * from finish();
rollback;
