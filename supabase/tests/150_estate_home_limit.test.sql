begin;
set search_path = public, extensions;
select plan(30);

-- Reads that must bypass RLS (a platform admin sees no estate rows by design).
create function tests.q(p_sql text) returns text language plpgsql security definer set search_path = ''
  as $$ declare r text; begin execute p_sql into r; return r; end $$;
grant execute on function tests.q(text) to authenticated;

-- Fixtures: an estate on the 100-home plan lowered to 3 homes for the test, one block with 2 units,
-- an estate super_admin, a plain resident, a platform admin.
insert into public.estates (id, name, slug, short_code, city) values
  ('15000000-0000-4000-8000-000000000001', 'Estate Batas', 'batas-150', 'BTS150', 'Depok'),
  ('15000000-0000-4000-8000-000000000002', 'Estate Bebas', 'bebas-150', 'BBS150', 'Depok');
insert into public.rts (id, estate_id, number) values
  ('15000000-0000-4000-8000-000000000011', '15000000-0000-4000-8000-000000000001', 1),
  ('15000000-0000-4000-8000-000000000012', '15000000-0000-4000-8000-000000000002', 1);
insert into public.blocks (id, estate_id, rt_id, code) values
  ('15000000-0000-4000-8000-000000000021', '15000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000011', 'A'),
  ('15000000-0000-4000-8000-000000000022', '15000000-0000-4000-8000-000000000002', '15000000-0000-4000-8000-000000000012', 'A');
insert into public.units (id, estate_id, block_id, rt_id, number, label) values
  ('15000000-0000-4000-8000-000000000031', '15000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000021', '15000000-0000-4000-8000-000000000011', '1', 'A-1'),
  ('15000000-0000-4000-8000-000000000032', '15000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000021', '15000000-0000-4000-8000-000000000011', '2', 'A-2');
select set_config('test.platform', tests.create_user('platform150@satupagar.test')::text, true);
insert into public.platform_admins (user_id) values (current_setting('test.platform')::uuid);
select set_config('test.admin', tests.create_user('admin150@batas.test', '15000000-0000-4000-8000-000000000001',
  array['super_admin']::public.app_role[])::text, true);
select set_config('test.warga', tests.create_user('warga150@batas.test', '15000000-0000-4000-8000-000000000001')::text, true);
select tests.make_resident(current_setting('test.warga')::uuid, '15000000-0000-4000-8000-000000000031', 'verified', true);

-- 1. Plan tiers and defaults ---------------------------------------------------------------------------------
select is(private.plan_tier_for_homes(0), 100, '0 homes fit the 100 plan');
select is(private.plan_tier_for_homes(87), 100, '87 homes fit the 100 plan');
select is(private.plan_tier_for_homes(100), 100, '100 homes still fit the 100 plan');
select is(private.plan_tier_for_homes(101), 200, '101 homes need the 200 plan');
select is(private.plan_tier_for_homes(500), 500, '500 homes fit the 500 plan');
select is(private.plan_tier_for_homes(501), null::integer, 'over 500 homes get no tier (custom quote)');
select is((select max_homes from public.estates where id = '15000000-0000-4000-8000-000000000001'), 100,
  'a new estate starts on the 100-home plan');
select is((select max_homes from public.estates where slug = 'kir2'), 100, 'the existing estate was given the plan that fits its homes');

-- 2. The limit on adding homes -------------------------------------------------------------------------------
update public.estates set max_homes = 3 where id = '15000000-0000-4000-8000-000000000001';
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok($$ insert into public.units (estate_id, block_id, rt_id, number, label)
  values ('15000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000021', '15000000-0000-4000-8000-000000000011', '3', 'A-3') $$,
  'the home that reaches the limit is accepted');
select throws_ok($$ insert into public.units (estate_id, block_id, rt_id, number, label)
  values ('15000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000021', '15000000-0000-4000-8000-000000000011', '4', 'A-4') $$,
  'P0001', 'plan.homes_limit_reached', 'one more home is refused');
select is((select count(*)::int from public.units where estate_id = '15000000-0000-4000-8000-000000000001'), 3, 'nothing was added');

select lives_ok($$ select public.bulk_import_units('[{"rt_number":1,"block_code":"A","unit_number":"1","occupancy_status":"rented"}]'::jsonb) $$,
  'an import that only updates existing homes works at the limit');
select is((select occupancy_status::text from public.units where id = '15000000-0000-4000-8000-000000000031'), 'rented', 'and it did update');
select throws_ok($$ select public.bulk_import_units('[{"rt_number":1,"block_code":"A","unit_number":"1"},{"rt_number":1,"block_code":"A","unit_number":"9"}]'::jsonb) $$,
  'P0001', 'plan.homes_limit_reached', 'an import that would add a home beyond the limit is refused');
select is((select count(*)::int from public.units where estate_id = '15000000-0000-4000-8000-000000000001'), 3, 'and the whole import is rolled back');

select is(public.get_estate_plan() ->> 'max_homes', '3', 'the board reads the plan limit');
select is(public.get_estate_plan() ->> 'units_count', '3', 'and the homes in use');
select is(public.get_estate_plan() ->> 'next_tier', '100', 'and the tier that would fit the next homes');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.warga')::uuid);
select throws_ok($$ select public.get_estate_plan() $$, '42501', 'common.forbidden', 'a resident cannot read the plan');
select tests.clear_auth();

update public.estates set max_homes = null where id = '15000000-0000-4000-8000-000000000001';
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok($$ insert into public.units (estate_id, block_id, rt_id, number, label)
  values ('15000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000021', '15000000-0000-4000-8000-000000000011', '4', 'A-4') $$,
  'an estate with no limit can add homes freely');
select tests.clear_auth();

-- 3. The platform admin sets the plan ------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok($$ select public.platform_set_estate_plan('15000000-0000-4000-8000-000000000001', 500) $$, '42501', 'common.forbidden',
  'an estate admin cannot raise their own limit');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal1');
select throws_ok($$ select public.platform_set_estate_plan('15000000-0000-4000-8000-000000000001', 500) $$, '42501', 'auth.mfa_required',
  'the platform admin needs MFA');
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select lives_ok($$ select public.platform_set_estate_plan('15000000-0000-4000-8000-000000000001', 200) $$, 'the platform admin sets a plan');
select is(tests.q($$select max_homes from public.estates where id = '15000000-0000-4000-8000-000000000001'$$), '200', 'it is stored');
select throws_ok($$ select public.platform_set_estate_plan('15000000-0000-4000-8000-000000000001', 3) $$, 'P0001', 'platform.plan_below_units',
  'a plan below the homes that exist is refused (4 homes)');
select throws_ok($$ select public.platform_set_estate_plan('15000000-0000-4000-8000-000000000001', 0) $$, 'P0001', 'common.invalid_input',
  'a plan of 0 is invalid');
select lives_ok($$ select public.platform_set_estate_plan('15000000-0000-4000-8000-000000000001', null) $$, 'no limit (custom deal) can be set');
select is(tests.q($$select max_homes from public.estates where id = '15000000-0000-4000-8000-000000000001'$$), null, 'stored as no limit');
select cmp_ok(tests.q($$select count(*) from public.audit_logs where action = 'rpc:platform_set_estate_plan'$$)::int, '>=', 2, 'plan changes are audited');
select ok(exists (select 1 from public.platform_list_estates() e where e.slug = 'batas-150' and e.max_homes is null and e.units_count = 4),
  'the console list shows the limit next to the homes in use');
select tests.clear_auth();

select * from finish();
rollback;
