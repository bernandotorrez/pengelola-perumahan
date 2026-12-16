begin;
set search_path = public, extensions;
select plan(21);

-- Seed estate kir2 (60 billable units). Components: Kas 20.000 + Security 95.000 + Sampah 35.000 = 150.000.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_label text;
begin
  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.cur', date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date::text, true);
  perform set_config('test.next', (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) + interval '1 month')::date::text, true);
  perform set_config('test.prev', (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) - interval '1 month')::date::text, true);
  foreach v_label in array array['C-12', 'A-1', 'A-2', 'A-3', 'A-4', 'A-5', 'A-6', 'A-7'] loop
    perform set_config('test.u_' || replace(v_label, '-', '_'), (select id::text from public.units where estate_id = v_estate and label = v_label), true);
  end loop;

  -- A-5 is not billable; C-12 holds a deposit equal to its reduced bill; A-7 has an old bill without items
  update public.units set is_billable = false where id = current_setting('test.u_A_5')::uuid;
  insert into public.unit_credits (estate_id, unit_id, amount, note)
  values (v_estate, current_setting('test.u_C_12')::uuid, 115000, 'Titipan');
  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status)
  values ('95000000-0000-4000-8000-0000000000a7', v_estate, current_setting('test.u_A_7')::uuid, 'ipl', current_setting('test.prev')::date, 150000, current_setting('test.prev')::date + 9, 'unpaid');
end $$;

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');

-- Setup through the public RPCs
select set_config('test.c_ipl', (select id::text from public.billing_components where code = 'ipl'), true);
select public.upsert_billing_component(current_setting('test.c_ipl')::uuid, 'IPL (belum dirinci)', false);
select set_config('test.c_kas', public.upsert_billing_component(null, 'Iuran Kas')::text, true);
select set_config('test.c_sec', public.upsert_billing_component(null, 'Iuran Security')::text, true);
select set_config('test.c_sam', public.upsert_billing_component(null, 'Iuran Sampah')::text, true);
select public.set_billing_rates(
  current_setting('test.cur')::date,
  jsonb_build_array(
    jsonb_build_object('component_id', current_setting('test.c_kas'), 'amount', 20000),
    jsonb_build_object('component_id', current_setting('test.c_sec'), 'amount', 95000),
    jsonb_build_object('component_id', current_setting('test.c_sam'), 'amount', 35000)
  ), 'Rincian uji');

-- Exemptions
select public.add_unit_component_exemption(current_setting('test.u_C_12')::uuid, array[current_setting('test.c_sam')::uuid], current_setting('test.cur')::date, null, 'Rumah belum dihuni');
select public.revoke_unit_component_exemption(
  (select (public.add_unit_component_exemption(current_setting('test.u_A_1')::uuid, array[current_setting('test.c_sam')::uuid], current_setting('test.cur')::date, null, 'Dicabut lagi'))[1])
);
select public.add_unit_component_exemption(current_setting('test.u_A_2')::uuid, array[current_setting('test.c_sam')::uuid], current_setting('test.cur')::date, current_setting('test.cur')::date, 'Hanya bulan ini');
select public.add_unit_component_exemption(current_setting('test.u_A_4')::uuid, array[current_setting('test.c_kas')::uuid, current_setting('test.c_sec')::uuid, current_setting('test.c_sam')::uuid], current_setting('test.cur')::date, null, 'Bebas semua');
select public.add_unit_component_exemption(current_setting('test.u_A_6')::uuid, array[current_setting('test.c_sam')::uuid], current_setting('test.cur')::date, current_setting('test.cur')::date, 'Uji bayar di muka');

-- Advance bills (A-6): the exemption covers this month only; the rate is the current-month rate
select is(
  (select array_agg(amount order by period) from public.create_advance_bills(current_setting('test.u_A_6')::uuid, 2)),
  array[115000::bigint, 150000::bigint],
  'advance bills evaluate exemptions per period (115.000 then 150.000)'
);

-- Monthly generation
select is(
  public.generate_monthly_bills(current_setting('test.estate')::uuid, current_setting('test.cur')::date),
  57,
  'generates for 60 units minus A-5 (not billable), A-4 (all exempt) and A-6 (already billed)'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_C_12')::uuid and period = current_setting('test.cur')::date),
  115000::bigint,
  'an exempted unit is billed without the exempted component'
);
select is(
  (select array_agg(i.amount order by i.amount) from public.bill_items i join public.bills b on b.id = i.bill_id
   where b.unit_id = current_setting('test.u_C_12')::uuid and b.period = current_setting('test.cur')::date),
  array[20000::bigint, 95000::bigint],
  'the exempted unit bill has the two remaining items'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_3')::uuid and period = current_setting('test.cur')::date),
  150000::bigint,
  'a unit without exemptions is billed the full amount'
);
select is(
  (select count(*)::int from public.bill_items i join public.bills b on b.id = i.bill_id
   where b.unit_id = current_setting('test.u_A_3')::uuid and b.period = current_setting('test.cur')::date),
  3,
  'a full bill has one item per component'
);
select is(
  (select coalesce(sum(i.amount), 0)::bigint from public.bill_items i join public.bills b on b.id = i.bill_id where b.period = current_setting('test.cur')::date),
  (select sum(amount)::bigint from public.bills where period = current_setting('test.cur')::date and bill_type = 'ipl'),
  'the sum of items equals the sum of bill amounts for the period'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_1')::uuid and period = current_setting('test.cur')::date),
  150000::bigint,
  'a revoked exemption does not apply'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_2')::uuid and period = current_setting('test.cur')::date),
  115000::bigint,
  'an exemption limited to this month applies this month'
);
select is(
  (select count(*)::int from public.bills where unit_id = current_setting('test.u_A_4')::uuid and bill_type = 'ipl'),
  0,
  'a unit exempted from every component gets no bill'
);
select is(
  (select count(*)::int from public.bills where unit_id = current_setting('test.u_A_5')::uuid and bill_type = 'ipl'),
  0,
  'a unit that is not billable is still skipped'
);
select is(
  public.generate_monthly_bills(current_setting('test.estate')::uuid, current_setting('test.cur')::date),
  0,
  'generation is idempotent'
);
select is(
  (select status::text from public.bills where unit_id = current_setting('test.u_C_12')::uuid and period = current_setting('test.cur')::date),
  'paid',
  'a deposit equal to the reduced bill pays it automatically'
);
select is(
  (select amount from public.bills where id = '95000000-0000-4000-8000-0000000000a7'),
  150000::bigint,
  'a bill issued before components existed is left untouched'
);
select is(
  (select count(*)::int from public.bill_items where bill_id = '95000000-0000-4000-8000-0000000000a7'),
  0,
  'an old bill gets no items'
);

-- A later rate applies only to later periods
select public.set_billing_rates(
  current_setting('test.next')::date,
  jsonb_build_array(jsonb_build_object('component_id', current_setting('test.c_sec'), 'amount', 100000))
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_3')::uuid and period = current_setting('test.cur')::date),
  150000::bigint,
  'a rate that starts next month does not change this month''s bills'
);
select public.generate_monthly_bills(current_setting('test.estate')::uuid, current_setting('test.next')::date);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_3')::uuid and period = current_setting('test.next')::date),
  155000::bigint,
  'next month uses the new Security rate (20.000 + 100.000 + 35.000)'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_C_12')::uuid and period = current_setting('test.next')::date),
  120000::bigint,
  'an open-ended exemption keeps applying next month (20.000 + 100.000)'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_6')::uuid and period = current_setting('test.next')::date),
  150000::bigint,
  'an advance bill created earlier keeps the rate it was created with'
);
select is(
  (select amount from public.bills where unit_id = current_setting('test.u_A_2')::uuid and period = current_setting('test.next')::date),
  155000::bigint,
  'an exemption that ended last month no longer applies'
);

-- A component whose first rate starts later still appears on advance bills for those months
select set_config('test.c_bonus', public.upsert_billing_component(null, 'Iuran Bonus')::text, true);
select public.set_billing_rates(
  current_setting('test.next')::date,
  jsonb_build_array(jsonb_build_object('component_id', current_setting('test.c_bonus'), 'amount', 10000))
);
select is(
  (select array_agg(amount order by period) from public.create_advance_bills(
     (select id from public.units where estate_id = current_setting('test.estate')::uuid and label = 'A-8'), 2)),
  array[160000::bigint, 160000::bigint],
  'advance bills include a component whose first rate starts before the billed month'
);

select tests.clear_auth();
select * from finish();
rollback;
