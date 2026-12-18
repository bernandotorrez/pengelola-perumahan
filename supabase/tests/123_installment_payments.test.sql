begin;
set search_path = public, extensions;
select plan(54);

-- Paying a bill in installments (T1.34 Task 2). warga C-12 = ...111, bendahara = ...106 (not the payer).
-- Acceptance example: IPL Rp 150.000 paid in 4 parts (50.000 + 40.000 + 30.000 + 30.000).

create or replace function tests.sub123(
  p_pay uuid, p_bills uuid[], p_amount bigint, p_alloc jsonb default null, p_plan jsonb default null
) returns uuid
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
    null,
    p_alloc,
    p_plan
  )
$$;
grant execute on function tests.sub123(uuid, uuid[], bigint, jsonb, jsonb) to authenticated;

create or replace function tests.bill123(p_n int, p_col text) returns text
language sql stable
as $$
  select case p_col when 'paid' then paid_amount::text else status::text end
  from public.bills where id = ('123b0000-0000-4000-8000-00000000000' || p_n)::uuid
$$;
grant execute on function tests.bill123(int, text) to authenticated;

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_c12 uuid;
begin
  select id into v_c12 from public.units where estate_id = v_estate and label = 'C-12';

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status) values
    ('123b0000-0000-4000-8000-000000000001', v_estate, v_c12, 'ipl', '2031-01-01', 150000, '2031-01-10', 'unpaid'),
    ('123b0000-0000-4000-8000-000000000002', v_estate, v_c12, 'ipl', '2031-02-01', 150000, '2031-02-10', 'unpaid'),
    ('123b0000-0000-4000-8000-000000000003', v_estate, v_c12, 'ipl', '2031-03-01', 150000, '2031-03-10', 'unpaid'),
    ('123b0000-0000-4000-8000-000000000004', v_estate, v_c12, 'ipl', '2031-04-01', 150000, '2031-04-10', 'unpaid'),
    ('123b0000-0000-4000-8000-000000000005', v_estate, v_c12, 'ipl', '2031-05-01', 150000, '2031-05-10', 'unpaid'),
    ('123b0000-0000-4000-8000-000000000006', v_estate, v_c12, 'ipl', '2000-01-01', 150000, '2000-01-10', 'unpaid');

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.c12', v_c12::text, true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
end $$;
-- 1. Off by default
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000001', array['123b0000-0000-4000-8000-000000000001']::uuid[], 50000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":50000}]$j$::jsonb, null); $t$, 'P0001', 'billing.installments_disabled', 'a part payment is refused while installments are off');
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000002', array['123b0000-0000-4000-8000-000000000001']::uuid[], 50000, null, $j${"mode":"flexible"}$j$::jsonb); $t$, 'P0001', 'billing.installments_disabled', 'a plan is refused while installments are off');
select tests.clear_auth();
update public.estate_settings set installments_enabled = true, installment_min_amount = 10000, installment_max_count = 12 where estate_id = current_setting('test.estate')::uuid;
-- 2. Validation
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000003', array['123b0000-0000-4000-8000-000000000001']::uuid[], 200000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":200000}]$j$::jsonb, null); $t$, 'P0001', 'billing.amount_exceeds_remaining', 'an installment above what is still owed is refused');
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000004', array['123b0000-0000-4000-8000-000000000001']::uuid[], 5000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":5000}]$j$::jsonb, null); $t$, 'P0001', 'billing.installment_below_minimum', 'an installment below the minimum is refused');
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000005', array['123b0000-0000-4000-8000-000000000001']::uuid[], 50000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000002","amount":50000}]$j$::jsonb, null); $t$, 'P0001', 'common.invalid_input', 'an allocation for a bill that is not being paid is refused');
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000006', array['123b0000-0000-4000-8000-000000000001']::uuid[], 50000, null, $j${"mode":"fixed","count":13}$j$::jsonb); $t$, 'P0001', 'common.invalid_input', 'a plan above the estate maximum is refused');
select tests.clear_auth();
-- 3. The acceptance example: 150.000 in four parts
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000010', array['123b0000-0000-4000-8000-000000000001']::uuid[], 50000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":50000}]$j$::jsonb, $j${"mode":"flexible"}$j$::jsonb);
select tests.clear_auth();
select is(tests.bill123(1, 'status'), 'pending_verification', 'the bill waits for verification while its installment is checked');
select is((select count(*)::int from public.bill_installment_plans where bill_id = '123b0000-0000-4000-8000-000000000001' and status = 'active' and mode = 'flexible'), 1, 'submitting with a plan creates one active plan');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000010');
select tests.clear_auth();
select is((tests.bill123(1, 'paid'))::text, '50000', 'installment 1 approved: Rp 50.000 paid');
select is((tests.bill123(1, 'status'))::text, 'unpaid', 'a part-paid bill stays unpaid (Dicicil)');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000011', array['123b0000-0000-4000-8000-000000000001']::uuid[], 40000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":40000}]$j$::jsonb, null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000011');
select tests.clear_auth();
select is((tests.bill123(1, 'paid'))::text, '90000', 'installment 2 approved: Rp 90.000 paid');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000012', array['123b0000-0000-4000-8000-000000000001']::uuid[], 30000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":30000}]$j$::jsonb, null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000012');
select tests.clear_auth();
select is((tests.bill123(1, 'paid'))::text, '120000', 'installment 3 approved: Rp 120.000 paid');
select is((tests.bill123(1, 'status'))::text, 'unpaid', 'still not settled after three parts');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000013', array['123b0000-0000-4000-8000-000000000001']::uuid[], 30000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000001","amount":30000}]$j$::jsonb, null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000013');
select tests.clear_auth();
select is((tests.bill123(1, 'paid'))::text, '150000', 'installment 4 approved: Rp 150.000 paid');
select is((tests.bill123(1, 'status'))::text, 'paid', 'the fourth part settles the bill');
select is((select status from public.bill_installment_plans where bill_id = '123b0000-0000-4000-8000-000000000001'), 'completed', 'the plan completes with the last part');
select is((select count(*)::int from public.receipts r join public.payment_allocations pa on pa.payment_id = r.payment_id where pa.bill_id = '123b0000-0000-4000-8000-000000000001' and r.voided_at is null), 4, 'one receipt per installment');
select is((select sum(ct.amount)::bigint from public.cash_transactions ct join public.payment_allocations pa on pa.payment_id = ct.payment_id join public.cash_categories cc on cc.id = ct.category_id where pa.bill_id = '123b0000-0000-4000-8000-000000000001' and cc.code = 'ipl' and ct.status = 'posted'), 150000::bigint, 'the cash book received 150.000 in total, part by part');
select is(((select r.snapshot -> 'items' -> 0 from public.receipts r where r.payment_id = '123a0000-0000-4000-8000-000000000013') ->> 'installment_no')::text, '4', 'the last receipt is installment 4');
select is(((select r.snapshot -> 'items' -> 0 from public.receipts r where r.payment_id = '123a0000-0000-4000-8000-000000000013') ->> 'paid_before')::text, '120000', 'the last receipt shows 120.000 paid before');
select is(((select r.snapshot -> 'items' -> 0 from public.receipts r where r.payment_id = '123a0000-0000-4000-8000-000000000013') ->> 'remaining')::text, '0', 'the last receipt shows nothing remaining');
select is(((select r.snapshot -> 'items' -> 0 from public.receipts r where r.payment_id = '123a0000-0000-4000-8000-000000000013') ->> 'is_settled')::text, 'true', 'the last receipt is marked settled');
-- 4. One pending installment per bill; reject leaves the balance alone
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000020', array['123b0000-0000-4000-8000-000000000002']::uuid[], 50000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000002","amount":50000}]$j$::jsonb, null);
select throws_ok($t$ select tests.sub123('123a0000-0000-4000-8000-000000000021', array['123b0000-0000-4000-8000-000000000002']::uuid[], 50000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000002","amount":50000}]$j$::jsonb, null); $t$, 'P0001', 'billing.bill_not_payable', 'a second installment cannot be sent while one waits for verification');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.reject_payment('123a0000-0000-4000-8000-000000000020', 'unreadable');
select tests.clear_auth();
select is((tests.bill123(2, 'status'))::text, 'unpaid', 'a rejected installment reopens the bill');
select is((tests.bill123(2, 'paid'))::text, '0', 'a rejected installment changes nothing paid');
-- 5. Fixed plan; the treasurer moves the allocation to another month
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000030', array['123b0000-0000-4000-8000-000000000003']::uuid[], 37500, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000003","amount":37500}]$j$::jsonb, $j${"mode":"fixed","count":4}$j$::jsonb);
select tests.clear_auth();
select is((select installment_count::int from public.bill_installment_plans where bill_id = '123b0000-0000-4000-8000-000000000003' and status = 'active' and mode = 'fixed'), 4, 'a fixed plan keeps its number of parts');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000030', $j$[{"bill_id":"123b0000-0000-4000-8000-000000000004","amount":37500}]$j$::jsonb);
select tests.clear_auth();
select is((tests.bill123(4, 'paid'))::text, '37500', 'the treasurer applied the installment to another month');
select is((tests.bill123(3, 'paid'))::text, '0', 'the month the resident chose was left untouched');
select is((tests.bill123(3, 'status'))::text, 'unpaid', 'and went back to unpaid');
-- 6. One payment split over two months
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000040', array['123b0000-0000-4000-8000-000000000003','123b0000-0000-4000-8000-000000000005']::uuid[], 100000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000003","amount":60000},{"bill_id":"123b0000-0000-4000-8000-000000000005","amount":40000}]$j$::jsonb, null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000040');
select tests.clear_auth();
select is((tests.bill123(3, 'paid'))::text, '60000', 'first month took 60.000');
select is((tests.bill123(5, 'paid'))::text, '40000', 'second month took 40.000');
-- 7. The last installment may be below the minimum
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000050', array['123b0000-0000-4000-8000-000000000003']::uuid[], 85000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000003","amount":85000}]$j$::jsonb, null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000050');
select tests.clear_auth();
select is((tests.bill123(3, 'paid'))::text, '145000', '85.000 more leaves 5.000');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.sub123('123a0000-0000-4000-8000-000000000051', array['123b0000-0000-4000-8000-000000000003']::uuid[], 5000, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000003","amount":5000}]$j$::jsonb, null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.approve_payment('123a0000-0000-4000-8000-000000000051');
select tests.clear_auth();
select is((tests.bill123(3, 'status'))::text, 'paid', 'a closing installment of 5.000 is accepted');
select is((tests.bill123(3, 'paid'))::text, '150000', 'and settles the bill');
-- 8. Cash payments by the treasurer
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.record_cash_payment(current_setting('test.c12')::uuid, array['123b0000-0000-4000-8000-000000000005']::uuid[], 150000, '00000000-0000-0000-0000-000000000701');
select is((tests.bill123(5, 'status'))::text, 'paid', 'a cash payment without amounts pays what is still owed');
select is((tests.bill123(5, 'paid'))::text, '150000', 'paid_amount reaches the bill amount');
select is((select coalesce(sum(amount), 0)::bigint from public.unit_credits where unit_id = current_setting('test.c12')::uuid), 40000::bigint, 'the excess over what was owed becomes deposit');
select public.record_cash_payment(current_setting('test.c12')::uuid, array['123b0000-0000-4000-8000-000000000004']::uuid[], 30000, '00000000-0000-0000-0000-000000000701', null, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000004","amount":30000}]$j$::jsonb);
select is((tests.bill123(4, 'paid'))::text, '67500', 'a cash installment adds to the month already part paid');
select throws_ok($t$ select public.record_cash_payment(current_setting('test.c12')::uuid, array['123b0000-0000-4000-8000-000000000004']::uuid[], 5000, '00000000-0000-0000-0000-000000000701', null, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000004","amount":5000}]$j$::jsonb) $t$, 'P0001', 'billing.installment_below_minimum', 'a cash installment below the minimum is refused');
select tests.clear_auth();
update public.estate_settings set installments_enabled = false where estate_id = current_setting('test.estate')::uuid;
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok($t$ select public.record_cash_payment(current_setting('test.c12')::uuid, array['123b0000-0000-4000-8000-000000000004']::uuid[], 30000, '00000000-0000-0000-0000-000000000701', null, $j$[{"bill_id":"123b0000-0000-4000-8000-000000000004","amount":30000}]$j$::jsonb) $t$, 'P0001', 'billing.installments_disabled', 'a cash installment is refused when installments are off');
select tests.clear_auth();
update public.estate_settings set installments_enabled = true where estate_id = current_setting('test.estate')::uuid;
-- 9. Voiding an installment's receipt takes it back off the bill
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.void_receipt((select id from public.receipts where payment_id = '123a0000-0000-4000-8000-000000000011'), 'Salah catat');
select is((tests.bill123(1, 'paid'))::text, '110000', 'voiding the 40.000 installment leaves 110.000 paid');
select is((tests.bill123(1, 'status'))::text, 'unpaid', 'and reopens the settled bill');
select is((select status from public.bill_installment_plans where bill_id = '123b0000-0000-4000-8000-000000000001' and mode = 'flexible'), 'active', 'a completed plan is active again');
-- 10. A bill with money paid cannot be cancelled or waived
select throws_ok($t$ select public.cancel_bill('123b0000-0000-4000-8000-000000000001', 'salah terbit') $t$, 'P0001', 'billing.bill_has_installments', 'a part-paid bill cannot be cancelled');
select throws_ok($t$ select public.waive_bill('123b0000-0000-4000-8000-000000000001', 'keringanan') $t$, 'P0001', 'billing.bill_has_installments', 'a part-paid bill cannot be waived');
-- 11. Balance
select is((public.get_unit_balance(current_setting('test.c12')::uuid) ->> 'installment_bill_count')::text, '2', 'two bills are being paid in installments');
select is((public.get_unit_balance(current_setting('test.c12')::uuid) ->> 'paid_in_installments_total')::text, '177500', '110.000 + 67.500 already paid on them');
select is((public.get_unit_balance(current_setting('test.c12')::uuid) ->> 'unpaid_total')::bigint, (select coalesce(sum(amount - paid_amount), 0)::bigint from public.bills where unit_id = current_setting('test.c12')::uuid and status = 'unpaid'), 'unpaid_total is what is still owed');
select tests.clear_auth();
-- 12. Deposit pays only what is still owed on a part-paid bill
update public.bills set paid_amount = 100000 where id = '123b0000-0000-4000-8000-000000000006';
insert into public.unit_credits (estate_id, unit_id, amount, note) values (current_setting('test.estate')::uuid, current_setting('test.c12')::uuid, 20000, 'tambahan');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.apply_unit_credits(current_setting('test.c12')::uuid);
select is((tests.bill123(6, 'status'))::text, 'paid', '60.000 of deposit settles the 50.000 still owed');
select is((tests.bill123(6, 'paid'))::text, '150000', 'paid_amount reaches the bill amount');
select is((select coalesce(sum(amount), 0)::bigint from public.unit_credits where unit_id = current_setting('test.c12')::uuid), 10000::bigint, 'only the remaining 50.000 was taken from the deposit');
select tests.clear_auth();
-- 13. Ending a plan
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select public.cancel_installment_plan('123b0000-0000-4000-8000-000000000001', 'ganti rencana');
select is((select status from public.bill_installment_plans where bill_id = '123b0000-0000-4000-8000-000000000001' and mode = 'flexible'), 'cancelled', 'the resident can end the plan');
select is((tests.bill123(1, 'paid'))::text, '110000', 'ending the plan keeps what was paid');
select throws_ok($t$ select public.cancel_installment_plan('123b0000-0000-4000-8000-000000000001') $t$, 'P0001', 'common.not_found', 'there is no active plan left to end');
select tests.clear_auth();
select * from finish();
rollback;
