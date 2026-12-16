begin;
set search_path = public, extensions;
select plan(22);

-- Seed estate (kir2): bendahara ...106, warga C-12 ...111.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_ipl uuid;
  v_c12 uuid;
  v_a1 uuid;
  v_bill_c12 uuid := gen_random_uuid();
  v_bill_a1 uuid := gen_random_uuid();
begin
  select id into v_ipl from public.billing_components where estate_id = v_estate and code = 'ipl';
  select id into v_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_a1 from public.units where estate_id = v_estate and label = 'A-1';

  perform set_config('test.ipl', coalesce(v_ipl::text, ''), true);
  perform set_config('test.bill_c12', v_bill_c12::text, true);
  perform set_config('test.bill_a1', v_bill_a1::text, true);

  insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status) values
    (v_bill_c12, v_estate, v_c12, 'ipl', '2030-01-01', 150000, '2030-01-10', 'unpaid'),
    (v_bill_a1, v_estate, v_a1, 'ipl', '2030-01-01', 150000, '2030-01-10', 'unpaid');

  insert into public.bill_items (estate_id, bill_id, component_id, name, amount) values
    (v_estate, v_bill_c12, v_ipl, 'IPL', 150000),
    (v_estate, v_bill_a1, v_ipl, 'IPL', 150000);

  insert into public.unit_component_exemptions (estate_id, unit_id, component_id, valid_from, reason)
  values (v_estate, v_c12, v_ipl, '2030-01-01', 'Rumah belum dihuni');
end $$;

-- 1-3. Backfill: every estate has exactly one default component and every seeded rate points to it
select is(
  (select count(*)::int from public.estates e
   where (select count(*) from public.billing_components c where c.estate_id = e.id and c.code = 'ipl') <> 1),
  0,
  'every estate has exactly one default ipl component'
);
select is(
  (select name from public.billing_components where estate_id = '00000000-0000-0000-0000-000000000001' and code = 'ipl'),
  'IPL (belum dirinci)',
  'the default component is named IPL (belum dirinci)'
);
select is(
  (select count(*)::int from public.billing_rates r
   where not exists (select 1 from public.billing_components c where c.id = r.component_id and c.code = 'ipl')),
  0,
  'every existing billing rate points at its estate default component'
);

-- 4-5. New estates get a component and rate inserts without component_id are filled
insert into public.estates (id, name, slug, short_code)
values ('93000000-0000-4000-8000-000000000001', 'Estate 93', 'estate-93', 'E93');
select is(
  (select count(*)::int from public.billing_components where estate_id = '93000000-0000-4000-8000-000000000001' and code = 'ipl'),
  1,
  'a new estate automatically receives the default component'
);
insert into public.billing_rates (estate_id, bill_type, amount, effective_from)
values ('93000000-0000-4000-8000-000000000001', 'ipl', 100000, '2026-01-01');
select is(
  (select component_id from public.billing_rates where estate_id = '93000000-0000-4000-8000-000000000001'),
  (select id from public.billing_components where estate_id = '93000000-0000-4000-8000-000000000001' and code = 'ipl'),
  'a rate inserted without component_id is attached to the default component'
);

-- 6. RLS on every new table
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in ('billing_components', 'bill_items', 'unit_component_exemptions')
     and c.relrowsecurity),
  3,
  'the three new tables have RLS enabled'
);

-- 7. Audit
select ok(
  (select count(*) from public.audit_logs where table_name = 'billing_components') > 0,
  'component inserts are written to audit_logs'
);

-- 8-9. Constraints
select throws_ok(
  $$ insert into public.billing_components (estate_id, code, name) values
       ('93000000-0000-4000-8000-000000000001', 'a1', 'Iuran Kas'),
       ('93000000-0000-4000-8000-000000000001', 'a2', 'IURAN KAS') $$,
  '23505',
  null,
  'component names are unique per estate ignoring case'
);
select throws_ok(
  $$ insert into public.unit_component_exemptions (estate_id, unit_id, component_id, valid_from, valid_until, reason)
     select '00000000-0000-0000-0000-000000000001', u.id, current_setting('test.ipl')::uuid, '2030-03-01', '2030-02-01', 'terbalik'
     from public.units u where u.estate_id = '00000000-0000-0000-0000-000000000001' limit 1 $$,
  '23514',
  null,
  'an exemption cannot end before it starts'
);

-- Financial rows are never deleted, not even by the table owner
select throws_ok(
  $$ delete from public.bill_items $$,
  'P0001', 'delete_not_allowed', 'bill items cannot be deleted'
);

select throws_ok(
  $$ delete from public.billing_components $$,
  'P0001', 'delete_not_allowed', 'components cannot be deleted'
);

-- 10-13. Warga (C-12)
select tests.authenticate_as('11111111-1111-1111-1111-111111111111'::uuid, 'aal1');
select ok((select count(*) from public.billing_components) >= 1, 'a resident reads the components of their estate');
select ok((select count(*) from public.billing_rates) >= 1, 'a resident reads the rates of their estate');
select is(
  (select count(*)::int from public.unit_component_exemptions),
  0,
  'a resident cannot read exemptions'
);
select is(
  (select count(*)::int from public.bill_items where bill_id in (current_setting('test.bill_c12')::uuid, current_setting('test.bill_a1')::uuid)),
  1,
  'a resident sees bill items only for visible bills'
);
select tests.clear_auth();

-- 14. Bendahara
select tests.authenticate_as('11111111-1111-1111-1111-111111111106'::uuid, 'aal2');
select is(
  (select count(*)::int from public.unit_component_exemptions),
  1,
  'bendahara reads exemptions of their estate'
);

-- 16-20. No direct writes (bendahara included)
select throws_ok(
  $$ insert into public.billing_components (estate_id, code, name) values ('00000000-0000-0000-0000-000000000001', 'x', 'X') $$,
  '42501', null, 'direct insert into billing_components is denied'
);
select throws_ok(
  $$ update public.billing_components set name = 'Ubah' $$,
  '42501', null, 'direct update of billing_components is denied'
);
select throws_ok(
  $$ delete from public.billing_components $$,
  '42501', null, 'direct delete from billing_components is denied'
);
select throws_ok(
  $$ insert into public.unit_component_exemptions (estate_id, unit_id, component_id, valid_from, reason)
     select '00000000-0000-0000-0000-000000000001', id, current_setting('test.ipl')::uuid, '2030-01-01', 'langsung' from public.units limit 1 $$,
  '42501', null, 'direct insert into unit_component_exemptions is denied'
);
select throws_ok(
  $$ insert into public.bill_items (estate_id, bill_id, component_id, name, amount)
     values ('00000000-0000-0000-0000-000000000001', current_setting('test.bill_c12')::uuid, current_setting('test.ipl')::uuid, 'X', 1) $$,
  '42501', null, 'direct insert into bill_items is denied'
);
select tests.clear_auth();

-- 15. Another estate sees none of this estate's rows
select set_config('test.other', tests.create_user('bend93@kir2.test', '93000000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[])::text, true);
select tests.authenticate_as(current_setting('test.other')::uuid, 'aal2');
select is(
  (select count(*)::int from public.billing_components where estate_id = '00000000-0000-0000-0000-000000000001')
  + (select count(*)::int from public.billing_rates where estate_id = '00000000-0000-0000-0000-000000000001')
  + (select count(*)::int from public.unit_component_exemptions where estate_id = '00000000-0000-0000-0000-000000000001')
  + (select count(*)::int from public.bill_items where estate_id = '00000000-0000-0000-0000-000000000001'),
  0,
  'another estate cannot read this estate components, rates, exemptions or bill items'
);
select tests.clear_auth();

select * from finish();
rollback;
