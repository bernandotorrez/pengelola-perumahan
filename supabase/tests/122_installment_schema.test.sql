begin;
set search_path = public, extensions;
select plan(39);

-- warga C-12 ...111; bendahara ...106; ketua_rw ...102; estate kir2. Another estate gets its own treasurer.
insert into public.estates (id, name, slug, short_code)
values ('122a0000-0000-4000-8000-000000000001', 'Estate 122', 'estate-122', 'E122');
insert into public.estate_settings (estate_id) values ('122a0000-0000-4000-8000-000000000001')
on conflict (estate_id) do nothing;

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_c12 uuid;
  v_a1 uuid;
  v_other_bend uuid;
begin
  select id into v_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_a1 from public.units where estate_id = v_estate and label = 'A-1';
  v_other_bend := tests.create_user('bend122@estate122.test', '122a0000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[]);

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status) values
    ('122b0000-0000-4000-8000-000000000001', v_estate, v_c12, 'ipl', '2031-01-01', 150000, '2031-01-10', 'unpaid'),
    ('122b0000-0000-4000-8000-000000000002', v_estate, v_c12, 'ipl', '2031-02-01', 150000, '2031-02-10', 'unpaid'),
    ('122b0000-0000-4000-8000-000000000003', v_estate, v_c12, 'ipl', '2031-03-01', 150000, '2031-03-10', 'unpaid'),
    ('122b0000-0000-4000-8000-000000000004', v_estate, v_a1, 'ipl', '2031-01-01', 150000, '2031-01-10', 'unpaid');

  insert into public.bill_installment_plans (id, estate_id, bill_id, unit_id, mode, installment_count) values
    ('122c0000-0000-4000-8000-000000000001', v_estate, '122b0000-0000-4000-8000-000000000001', v_c12, 'fixed', 4),
    ('122c0000-0000-4000-8000-000000000002', v_estate, '122b0000-0000-4000-8000-000000000004', v_a1, 'flexible', null);

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.other_bend', v_other_bend::text, true);
  perform set_config('test.c12', v_c12::text, true);
end $$;

-- 1. Bills: paid_amount defaults to 0 and follows the paid status
select is(
  (select paid_amount::text from public.bills where id = '122b0000-0000-4000-8000-000000000001'),
  '0', 'a new bill has paid nothing');

update public.bills set status = 'paid', paid_at = now() where id = '122b0000-0000-4000-8000-000000000002';
select is(
  (select paid_amount::text from public.bills where id = '122b0000-0000-4000-8000-000000000002'),
  '150000', 'a bill marked paid by the existing payment functions counts as fully paid');

update public.bills set status = 'unpaid', paid_at = null where id = '122b0000-0000-4000-8000-000000000002';
select is(
  (select paid_amount::text from public.bills where id = '122b0000-0000-4000-8000-000000000002'),
  '0', 'reopening it (void) clears the amount paid');

insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status)
select '122b0000-0000-4000-8000-000000000005', estate_id, unit_id, 'ipl', '2031-04-01', 150000, '2031-04-10', 'paid'
from public.bills where id = '122b0000-0000-4000-8000-000000000004';
select is(
  (select paid_amount::text from public.bills where id = '122b0000-0000-4000-8000-000000000005'),
  '150000', 'a bill inserted as paid counts as fully paid');

select throws_ok(
  $$ update public.bills set paid_amount = 150001 where id = '122b0000-0000-4000-8000-000000000001' $$,
  '23514', null, 'paid_amount cannot exceed the bill amount');
select throws_ok(
  $$ update public.bills set paid_amount = -1 where id = '122b0000-0000-4000-8000-000000000001' $$,
  '23514', null, 'paid_amount cannot be negative');
select throws_ok(
  $$ update public.bills set status = 'paid', paid_amount = 50000 where id = '122b0000-0000-4000-8000-000000000001' $$,
  '23514', null, 'a bill cannot be paid with less than its amount');
select lives_ok(
  $$ update public.bills set paid_amount = 50000 where id = '122b0000-0000-4000-8000-000000000001' $$,
  'a bill that is still open may hold a partial amount');
select is(
  (select status::text from public.bills where id = '122b0000-0000-4000-8000-000000000001'),
  'unpaid', 'a partly paid bill stays unpaid until it is settled');
update public.bills set paid_amount = 0 where id = '122b0000-0000-4000-8000-000000000001';

-- 2. Nobody but the functions writes the amount paid
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(
  $$ update public.bills set paid_amount = 50000 where id = '122b0000-0000-4000-8000-000000000001' $$,
  '42501', null, 'not even the treasurer can write paid_amount directly');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  $$ update public.bills set paid_amount = 150000 where id = '122b0000-0000-4000-8000-000000000001' $$,
  '42501', null, 'a resident cannot write paid_amount either');
select tests.clear_auth();

-- 3. Plans: shape
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
     select estate_id, id, unit_id, 'fixed', null from public.bills where id = '122b0000-0000-4000-8000-000000000003' $$,
  '23514', null, 'a fixed plan needs a count');
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
     select estate_id, id, unit_id, 'flexible', 3 from public.bills where id = '122b0000-0000-4000-8000-000000000003' $$,
  '23514', null, 'a flexible plan has no count');
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
     select estate_id, id, unit_id, 'fixed', 1 from public.bills where id = '122b0000-0000-4000-8000-000000000003' $$,
  '23514', null, 'one installment is not an installment plan');
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
     select estate_id, id, unit_id, 'fixed', 13 from public.bills where id = '122b0000-0000-4000-8000-000000000003' $$,
  '23514', null, 'more than twelve installments is refused');
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, status)
     select estate_id, id, unit_id, 'flexible', 'paused' from public.bills where id = '122b0000-0000-4000-8000-000000000003' $$,
  '23514', null, 'an unknown plan status is refused');
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
     values ('00000000-0000-0000-0000-000000000001', '122b0000-0000-4000-8000-000000000001',
             (select id from public.units where label = 'C-12' and estate_id = '00000000-0000-0000-0000-000000000001'), 'fixed', 3) $$,
  '23505', null, 'a bill has one active plan at a time');
select lives_ok(
  $$ update public.bill_installment_plans set status = 'cancelled', cancelled_reason = 'ganti rencana'
     where id = '122c0000-0000-4000-8000-000000000001' $$,
  'a plan can be cancelled with a reason');
select lives_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode)
     select estate_id, id, unit_id, 'flexible' from public.bills where id = '122b0000-0000-4000-8000-000000000001' $$,
  'once the old plan is cancelled the bill can take a new one');
select throws_ok(
  $$ delete from public.bill_installment_plans where id = '122c0000-0000-4000-8000-000000000001' $$,
  'P0001', 'delete_not_allowed', 'plans are never deleted');
select cmp_ok(
  (select count(*)::int from public.audit_logs where table_name = 'bill_installment_plans' and action = 'insert'),
  '>=', 3, 'plan inserts are audited');

-- 4. Plans: row level security
select is(
  (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.bill_installment_plans'::regclass),
  true, 'row level security is enabled and forced');

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select count(*)::int from public.bill_installment_plans where unit_id = current_setting('test.c12')::uuid),
  2, 'a resident sees the plans of their own house');
select is(
  (select count(*)::int from public.bill_installment_plans where unit_id <> current_setting('test.c12')::uuid),
  0, 'and none of another house');
select throws_ok(
  $$ insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode)
     select estate_id, id, unit_id, 'flexible' from public.bills where id = '122b0000-0000-4000-8000-000000000003' $$,
  '42501', null, 'a resident cannot create a plan directly (the function does)');
select throws_ok(
  $$ update public.bill_installment_plans set status = 'completed' where id = '122c0000-0000-4000-8000-000000000002' $$,
  '42501', null, 'nor change one');

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  (select count(*)::int from public.bill_installment_plans where bill_id in (
     '122b0000-0000-4000-8000-000000000001', '122b0000-0000-4000-8000-000000000004')),
  3, 'the treasurer sees every house');
select tests.authenticate_as(current_setting('test.other_bend')::uuid, 'aal2');
select is(
  (select count(*)::int from public.bill_installment_plans),
  0, 'the treasurer of another estate sees nothing');
select tests.clear_auth();

-- 5. Settings
select is(
  (select installments_enabled::text || '/' || installment_min_amount || '/' || installment_max_count
   from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  'false/10000/12', 'installments are off by default, so existing houses behave as before');

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.update_finance_settings('{"installments_enabled": true, "installment_min_amount": 5000, "installment_max_count": 6}'::jsonb);
select is(
  (select installments_enabled::text || '/' || installment_min_amount || '/' || installment_max_count
   from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  'true/5000/6', 'the treasurer saves the three installment settings');
select public.update_finance_settings('{"unique_code_enabled": true}'::jsonb);
select is(
  (select installments_enabled::text || '/' || installment_min_amount || '/' || installment_max_count
   from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  'true/5000/6', 'a patch without those keys leaves them alone');
select throws_ok($$ select public.update_finance_settings('{"installments_enabled": "yes"}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'the switch must be a boolean');
select throws_ok($$ select public.update_finance_settings('{"installment_min_amount": -1}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'a negative minimum is refused');
select throws_ok($$ select public.update_finance_settings('{"installment_min_amount": 1.5}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'a fractional minimum is refused (rupiah only)');
select throws_ok($$ select public.update_finance_settings('{"installment_max_count": 1}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'a maximum below 2 is refused');
select throws_ok($$ select public.update_finance_settings('{"installment_max_count": 13}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'a maximum above 12 is refused');
select throws_ok($$ select public.update_finance_settings('{"installment_max_count": "abc"}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'a non-numeric maximum is refused');

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok($$ select public.update_finance_settings('{"installments_enabled": false}'::jsonb) $$,
  '42501', 'finance.insufficient_permission', 'only the treasurer or system admin changes them');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok($$ select public.update_finance_settings('{"installments_enabled": false}'::jsonb) $$,
  '42501', 'auth.mfa_required', 'and only with MFA');

select tests.clear_auth();
select * from finish();
rollback;
