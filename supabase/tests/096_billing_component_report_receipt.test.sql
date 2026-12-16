begin;
set search_path = public, extensions;
select plan(17);

-- Kas 20.000 + Security 95.000 + Sampah 35.000. C-12 exempt from Sampah. 60 units billed this month.
-- A-1 paid, A-2 waived, A-3 cancelled; A-7 has an old paid bill without items.
insert into public.estates (id, name, slug, short_code)
values ('96000000-0000-4000-8000-000000000001', 'Estate 96', 'estate-96', 'E96');

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_label text;
begin
  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.cur', date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date::text, true);
  perform set_config('test.prev', (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) - interval '1 month')::date::text, true);
  foreach v_label in array array['C-12', 'A-1', 'A-2', 'A-3', 'A-7'] loop
    perform set_config('test.u_' || replace(v_label, '-', '_'), (select id::text from public.units where estate_id = v_estate and label = v_label), true);
  end loop;
  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status, paid_at)
  values ('96000000-0000-4000-8000-0000000000a7', v_estate, current_setting('test.u_A_7')::uuid, 'ipl',
          current_setting('test.prev')::date, 150000, current_setting('test.prev')::date + 9, 'paid', now());
end $$;

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.upsert_billing_component((select id from public.billing_components where code = 'ipl'), 'IPL (belum dirinci)', false);
select set_config('test.c_kas', public.upsert_billing_component(null, 'Iuran Kas')::text, true);
select set_config('test.c_sec', public.upsert_billing_component(null, 'Iuran Security')::text, true);
select set_config('test.c_sam', public.upsert_billing_component(null, 'Iuran Sampah')::text, true);
select public.set_billing_rates(
  current_setting('test.cur')::date,
  jsonb_build_array(
    jsonb_build_object('component_id', current_setting('test.c_kas'), 'amount', 20000),
    jsonb_build_object('component_id', current_setting('test.c_sec'), 'amount', 95000),
    jsonb_build_object('component_id', current_setting('test.c_sam'), 'amount', 35000)
  ));
select public.add_unit_component_exemption(current_setting('test.u_C_12')::uuid, array[current_setting('test.c_sam')::uuid], current_setting('test.cur')::date, null, 'Rumah belum dihuni');
select public.generate_monthly_bills(current_setting('test.estate')::uuid, current_setting('test.cur')::date);
select tests.clear_auth();

-- States and payments, written as the system would
update public.bills set status = 'paid', paid_at = now() where unit_id = current_setting('test.u_A_1')::uuid and period = current_setting('test.cur')::date;
update public.bills set status = 'waived' where unit_id = current_setting('test.u_A_2')::uuid and period = current_setting('test.cur')::date;
update public.bills set status = 'cancelled' where unit_id = current_setting('test.u_A_3')::uuid and period = current_setting('test.cur')::date;

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_pay_c12 uuid := gen_random_uuid();
  v_pay_old uuid := gen_random_uuid();
begin
  insert into public.payments (id, estate_id, unit_id, method, amount, status)
  values (v_pay_c12, v_estate, current_setting('test.u_C_12')::uuid, 'cash', 115000, 'approved'),
         (v_pay_old, v_estate, current_setting('test.u_A_7')::uuid, 'cash', 150000, 'approved');
  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount) values
    (v_estate, v_pay_c12, (select id from public.bills where unit_id = current_setting('test.u_C_12')::uuid and period = current_setting('test.cur')::date), 115000),
    (v_estate, v_pay_old, '96000000-0000-4000-8000-0000000000a7', 150000);
  perform set_config('test.rcpt_c12', (private.issue_receipt_for_payment(v_pay_c12, null)).id::text, true);
  perform set_config('test.rcpt_old', (private.issue_receipt_for_payment(v_pay_old, null)).id::text, true);
end $$;

-- Receipts
select is(
  (select snapshot -> 'items' -> 0 -> 'components' from public.receipts where id = current_setting('test.rcpt_c12')::uuid),
  '[{"name": "Iuran Kas", "amount": 20000}, {"name": "Iuran Security", "amount": 95000}]'::jsonb,
  'a new receipt lists the bill components'
);
select is(
  (select snapshot -> 'items' -> 0 -> 'components' from public.receipts where id = current_setting('test.rcpt_old')::uuid),
  '[]'::jsonb,
  'a receipt for an old bill without items has no components'
);

-- Report
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select set_config('test.report', public.get_component_report(current_setting('test.prev')::date, current_setting('test.cur')::date)::text, true);

select is(
  (select (e ->> 'billed')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e ->> 'component_name' = 'Iuran Kas' and e ->> 'period' = current_setting('test.cur')),
  59 * 20000::bigint,
  'Kas billed counts every non-cancelled bill (60 minus the cancelled one)'
);
select is(
  (select (e ->> 'billed')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e ->> 'component_name' = 'Iuran Sampah' and e ->> 'period' = current_setting('test.cur')),
  58 * 35000::bigint,
  'Sampah billed excludes the exempted unit and the cancelled bill'
);
select is(
  (select (e ->> 'paid')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e ->> 'component_name' = 'Iuran Kas' and e ->> 'period' = current_setting('test.cur')),
  20000::bigint,
  'Kas paid counts the paid bill'
);
select is(
  (select (e ->> 'waived')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e ->> 'component_name' = 'Iuran Kas' and e ->> 'period' = current_setting('test.cur')),
  20000::bigint,
  'Kas waived counts the waived bill'
);
select is(
  (select (e ->> 'outstanding')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e ->> 'component_name' = 'Iuran Kas' and e ->> 'period' = current_setting('test.cur')),
  (59 * 20000 - 20000 - 20000)::bigint,
  'Kas outstanding is the rest'
);
select is(
  (select sum((e ->> 'billed')::bigint)::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e where e ->> 'period' = current_setting('test.cur')),
  (select sum(amount)::bigint from public.bills where period = current_setting('test.cur')::date and bill_type = 'ipl' and status <> 'cancelled'),
  'the report total for the month equals the sum of non-cancelled bills'
);
select is(
  (select (e ->> 'billed')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e -> 'component_id' = 'null'::jsonb and e ->> 'period' = current_setting('test.prev')),
  150000::bigint,
  'an old bill without items appears as a row without a component'
);
select is(
  (select (e ->> 'paid')::bigint from jsonb_array_elements(current_setting('test.report')::jsonb) e
   where e -> 'component_id' = 'null'::jsonb and e ->> 'period' = current_setting('test.prev')),
  150000::bigint,
  'the row without a component keeps its paid amount'
);
select throws_ok(
  $$ select public.get_component_report('2026-01-01', '2028-01-01') $$,
  'P0001', 'common.invalid_input', 'a range of 25 months is rejected'
);
select throws_ok(
  $$ select public.get_component_report('2026-05-01', '2026-04-01') $$,
  'P0001', 'common.invalid_input', 'an inverted range is rejected'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select ok(
  jsonb_array_length(public.get_component_report(current_setting('test.cur')::date, current_setting('test.cur')::date)) > 0,
  'ketua_rw can read the report'
);
select tests.clear_auth();

-- A renamed component carries one stable label in the report
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.upsert_billing_component(current_setting('test.c_kas')::uuid, 'Iuran Kas Baru');
select is(
  (select e ->> 'component_name' from jsonb_array_elements(public.get_component_report(current_setting('test.cur')::date, current_setting('test.cur')::date)) e
   where e ->> 'component_id' = current_setting('test.c_kas')),
  'Iuran Kas Baru',
  'a renamed component shows its current name in the report'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select throws_ok(
  $$ select public.get_component_report(current_date, current_date) $$,
  '42501', 'finance.insufficient_permission', 'sekretaris cannot read the report'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok(
  $$ select public.get_component_report(current_date, current_date) $$,
  '42501', 'auth.mfa_required', 'MFA is required for the report'
);
select tests.clear_auth();

select set_config('test.other', tests.create_user('bend96@kir2.test', '96000000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[])::text, true);
select tests.authenticate_as(current_setting('test.other')::uuid, 'aal2');
select is(
  public.get_component_report(current_setting('test.prev')::date, current_setting('test.cur')::date),
  '[]'::jsonb,
  'another estate sees an empty report'
);
select tests.clear_auth();

select * from finish();
rollback;
