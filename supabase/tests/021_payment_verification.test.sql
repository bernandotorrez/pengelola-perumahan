begin;
set search_path = public, extensions;
select plan(9);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_bend uuid := '11111111-1111-1111-1111-111111111106';
  v_warga uuid := '11111111-1111-1111-1111-111111111111';
  v_bill1 uuid := gen_random_uuid();
  v_bill2 uuid := gen_random_uuid();
  v_bill3 uuid := gen_random_uuid();
  v_pay_self uuid := gen_random_uuid();
  v_pay_exact uuid := gen_random_uuid();
  v_pay_partial uuid := gen_random_uuid();
  v_pay_reject uuid := gen_random_uuid();
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status) values
    (v_bill1, v_estate, v_unit_c12, 'ipl', '2026-08-01', 150000, '2026-08-10', 'pending_verification'),
    (v_bill2, v_estate, v_unit_c12, 'ipl', '2026-09-01', 150000, '2026-09-10', 'pending_verification'),
    (v_bill3, v_estate, v_unit_c12, 'ipl', '2026-10-01', 150000, '2026-10-10', 'pending_verification');

  -- Payment submitted by bendahara (must block self-review)
  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, proof_paths, cash_account_id, status)
  values (v_pay_self, v_estate, v_unit_c12, v_bend, 'transfer', 150000, array['e/u/p/1.jpg'], '00000000-0000-0000-0000-000000000701', 'pending');

  -- Overpayment (Rp 175.000 for Rp 150.000 bill1 -> +25.000 unit_credits)
  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, transfer_date, proof_paths, cash_account_id, status)
  values (v_pay_exact, v_estate, v_unit_c12, v_warga, 'transfer', 175000, current_date, array['e/u/p/2.jpg'], '00000000-0000-0000-0000-000000000701', 'pending');
  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
  values (v_estate, v_pay_exact, v_bill1, 150000);

  -- Partial payment linked to bill2 + bill3 with amount 150.000
  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, transfer_date, proof_paths, cash_account_id, status)
  values (v_pay_partial, v_estate, v_unit_c12, v_warga, 'transfer', 150000, current_date, array['e/u/p/3.jpg'], '00000000-0000-0000-0000-000000000701', 'pending');
  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount) values
    (v_estate, v_pay_partial, v_bill2, 150000),
    (v_estate, v_pay_partial, v_bill3, 150000);

  -- Payment to reject
  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, proof_paths, cash_account_id, status)
  values (v_pay_reject, v_estate, v_unit_c12, v_warga, 'transfer', 150000, array['e/u/p/4.jpg'], '00000000-0000-0000-0000-000000000701', 'pending');

  perform set_config('test.bend', v_bend::text, true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.bill1', v_bill1::text, true);
  perform set_config('test.bill2', v_bill2::text, true);
  perform set_config('test.bill3', v_bill3::text, true);
  perform set_config('test.pay_self', v_pay_self::text, true);
  perform set_config('test.pay_exact', v_pay_exact::text, true);
  perform set_config('test.pay_partial', v_pay_partial::text, true);
  perform set_config('test.pay_reject', v_pay_reject::text, true);
end $$;

-- 1. Self-review forbidden
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(
  $$ select public.approve_payment(current_setting('test.pay_self')::uuid) $$,
  'P0001',
  'billing.self_review_forbidden',
  'bendahara cannot approve own submitted payment'
);

-- 2, 3, 4. Overpayment creates receipt, posts IPL + unit_deposit_in cash txs, and adds +25.000 unit_credits
select ok(
  (public.approve_payment(current_setting('test.pay_exact')::uuid)).id is not null,
  'approve_payment issues receipt on valid approval'
);
select is(
  (select coalesce(sum(amount), 0)::bigint from public.unit_credits where unit_id = current_setting('test.unit_c12')::uuid),
  25000::bigint,
  'excess payment amount is credited to unit_credits'
);
select is(
  (select coalesce(sum(amount), 0)::bigint from public.cash_transactions where payment_id = current_setting('test.pay_exact')::uuid),
  175000::bigint,
  'cash_transactions sum matches approved payment + excess deposit'
);

-- 5. Underpayment without explicit p_allocations throws billing.amount_mismatch
select throws_ok(
  $$ select public.approve_payment(current_setting('test.pay_partial')::uuid) $$,
  'P0001',
  'billing.amount_mismatch',
  'approve_payment rejects underpayment without explicit p_allocations'
);

-- 6 & 7. Underpayment with explicit p_allocations pays selected bill2 and returns bill3 to unpaid
select ok(
  (public.approve_payment(
    current_setting('test.pay_partial')::uuid,
    jsonb_build_array(jsonb_build_object('bill_id', current_setting('test.bill2')))
  )).id is not null,
  'approve_payment succeeds with explicit manual allocation subset'
);
select is(
  (select status::text from public.bills where id = current_setting('test.bill3')::uuid),
  'unpaid',
  'unselected bill returns to unpaid after partial allocation'
);

-- 8. Reject payment updates status and sets rejection_reason
select public.reject_payment(current_setting('test.pay_reject')::uuid, 'amount_mismatch', null);
select is(
  (select status::text || ':' || rejection_reason from public.payments where id = current_setting('test.pay_reject')::uuid),
  'rejected:Nominal tidak sesuai',
  'reject_payment records preset rejection reason'
);

-- 9. Approved payment allocations remain delete-protected
select tests.clear_auth();
select throws_ok(
  $$ delete from public.payment_allocations where payment_id = current_setting('test.pay_exact')::uuid $$,
  'P0001',
  'delete_not_allowed',
  'approved payment_allocations row cannot be deleted'
);

select * from finish();
rollback;
