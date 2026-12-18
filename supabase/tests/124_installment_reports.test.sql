begin;
set search_path = public, extensions;
select plan(18);

-- Reports, compliance and reminders for part-paid bills (T1.35). Period 2032-01 is empty in the seed.
-- C-12 (RT 3): 150.000 bill with 50.000 paid, fixed plan of 4 parts. A-1 (RT 1): 150.000 bill, settled.
-- 2032-03: C-12 bill with two components (100.000 + 50.000) and 50.000 paid.

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_c12 uuid;
  v_a1 uuid;
begin
  select id into v_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_a1 from public.units where estate_id = v_estate and label = 'A-1';

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status, paid_amount) values
    ('124b0000-0000-4000-8000-000000000001', v_estate, v_c12, 'ipl', '2032-01-01', 150000, '2032-01-10', 'unpaid', 50000),
    ('124b0000-0000-4000-8000-000000000002', v_estate, v_a1, 'ipl', '2032-01-01', 150000, '2032-01-10', 'paid', 150000),
    ('124b0000-0000-4000-8000-000000000003', v_estate, v_c12, 'ipl', '2032-02-01', 150000, current_date + 3, 'unpaid', 50000),
    ('124b0000-0000-4000-8000-000000000004', v_estate, v_c12, 'ipl', '2032-03-01', 150000, '2032-03-10', 'unpaid', 50000);

  insert into public.bill_installment_plans (estate_id, bill_id, unit_id, mode, installment_count)
  values (v_estate, '124b0000-0000-4000-8000-000000000001', v_c12, 'fixed', 4);

  insert into public.billing_components (id, estate_id, code, name, sort_order) values
    ('124c0000-0000-4000-8000-000000000001', v_estate, 'c124a', 'Keamanan 124', 91),
    ('124c0000-0000-4000-8000-000000000002', v_estate, 'c124b', 'Kebersihan 124', 92);
  insert into public.bill_items (estate_id, bill_id, component_id, name, amount) values
    (v_estate, '124b0000-0000-4000-8000-000000000004', '124c0000-0000-4000-8000-000000000001', 'Keamanan 124', 100000),
    (v_estate, '124b0000-0000-4000-8000-000000000004', '124c0000-0000-4000-8000-000000000002', 'Kebersihan 124', 50000);

  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rt3', '11111111-1111-1111-1111-111111111105', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
end $$;

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');

-- 1. Compliance view
select is(
  (select collected_amount::text from public.v_unit_ipl_status v join public.units u on u.id = v.unit_id where u.label = 'C-12' and v.period = '2032-01-01'),
  '50000', 'the view counts what a part-paid bill has received');
select is(
  (select status from public.v_unit_ipl_status v join public.units u on u.id = v.unit_id where u.label = 'C-12' and v.period = '2032-01-01'),
  'unpaid', 'a part-paid house is still not compliant');
select is(
  (select has_installment from public.v_unit_ipl_status v join public.units u on u.id = v.unit_id where u.label = 'C-12' and v.period = '2032-01-01'),
  true, 'and is marked as paying in installments');
select is(
  (select has_installment from public.v_unit_ipl_status v join public.units u on u.id = v.unit_id where u.label = 'A-1' and v.period = '2032-01-01'),
  false, 'a settled house is not');

-- 2. Dashboard
select is(
  (public.get_compliance_dashboard('2032-01-01') -> 'kpi' ->> 'collected_amount'),
  '200000', 'collected = 150.000 settled + 50.000 part paid');
select is(
  (public.get_compliance_dashboard('2032-01-01') -> 'kpi' ->> 'paid_units'),
  '1', 'only the settled house counts as paid');
select is(
  (public.get_compliance_dashboard('2032-01-01') -> 'kpi' ->> 'installment_units'),
  '1', 'one house is paying in installments');
select is(
  (public.get_compliance_dashboard('2032-01-01') -> 'kpi' ->> 'installment_paid_amount'),
  '50000', 'and has paid 50.000 so far');
select is(
  (public.get_compliance_dashboard('2032-01-01') -> 'kpi' ->> 'arrears_amount')::bigint,
  (select coalesce(sum(b.amount - b.paid_amount), 0)::bigint
     from public.bills b join public.units u on u.id = b.unit_id and u.is_billable
    where b.estate_id = current_setting('test.estate')::uuid and b.bill_type = 'ipl' and b.period <= '2032-01-01'
      and b.status in ('unpaid', 'pending_verification')),
  'arrears add up what is still owed, not the full amounts');

-- 3. Arrears list and bill summary
select is(
  (select (x ->> 'total_arrears')::bigint
     from jsonb_array_elements(public.get_arrears(1, null, 100, null, null, null, '2032-01-01')) x
    where x ->> 'unit_label' = 'C-12'),
  (select coalesce(sum(b.amount - b.paid_amount), 0)::bigint
     from public.bills b join public.units u on u.id = b.unit_id
    where u.label = 'C-12' and b.estate_id = current_setting('test.estate')::uuid and b.bill_type = 'ipl'
      and b.period <= '2032-01-01' and b.status in ('unpaid', 'pending_verification')),
  'the arrears list shows what C-12 still owes');
select is(
  (public.get_bill_summary('2032-01-01') ->> 'unpaid_amount'),
  '100000', 'the bill summary counts the 100.000 still owed, not 150.000');

-- 4. Component report: stays outstanding in full; the part received is shared by component
select is(
  (select (x ->> 'outstanding')::bigint
     from jsonb_array_elements(public.get_component_report('2032-03-01', '2032-03-01')) x
    where x ->> 'component_name' = 'Keamanan 124'),
  100000::bigint, 'a bill being paid in installments is reported outstanding in full');
select is(
  (select (x ->> 'installment_collected')::bigint
     from jsonb_array_elements(public.get_component_report('2032-03-01', '2032-03-01')) x
    where x ->> 'component_name' = 'Keamanan 124'),
  33334::bigint, 'the larger component takes 2/3 of the 50.000 received, plus the 1 rupiah rounding difference');
select is(
  (select (x ->> 'installment_collected')::bigint
     from jsonb_array_elements(public.get_component_report('2032-03-01', '2032-03-01')) x
    where x ->> 'component_name' = 'Kebersihan 124'),
  16666::bigint, 'the smaller component takes 1/3, rounded down, so the shares add up to 50.000');

select tests.clear_auth();

-- 5. Reminders say what is still owed
select private.run_billing_reminders_for_estate(current_setting('test.estate')::uuid, current_date);
select ok(
  exists (select 1 from public.notifications n
          where n.estate_id = current_setting('test.estate')::uuid
            and n.body ~ 'dengan sisa Rp 100[.,]000'),
  'the reminder names the Rp 100.000 still owed');

-- 6. Installment overview
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  (public.list_installment_overview('2032-01-01') ->> 'total_bills'),
  '1', 'the overview lists the one house paying in installments');
select is(
  (public.list_installment_overview('2032-01-01') -> 'rows' -> 0 ->> 'parts_left'),
  '4', 'a fixed plan of 4 with nothing approved yet has 4 parts left');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  $$ select public.list_installment_overview('2032-01-01') $$,
  '42501', 'finance.insufficient_permission', 'a resident cannot read the overview');
select tests.clear_auth();

select * from finish();
rollback;
