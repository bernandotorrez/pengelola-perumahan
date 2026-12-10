begin;
set search_path = public, extensions;
select plan(12);

-- Generic check: every public table has RLS enabled
select is(
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity),
  0::bigint,
  'every public table has RLS enabled'
);

-- Setup two estates (E1, E2) and two RTs in E1 (RT01, RT03)
insert into public.estates (id, name, slug, short_code) values
  ('20000000-0000-0000-0000-0000000000e1', 'Estate 1', 'e1-rls', 'E1'),
  ('20000000-0000-0000-0000-0000000000e2', 'Estate 2', 'e2-rls', 'E2');

insert into public.rts (id, estate_id, number) values
  ('20000000-0000-0000-0000-000000000a01', '20000000-0000-0000-0000-0000000000e1', 1),
  ('20000000-0000-0000-0000-000000000a03', '20000000-0000-0000-0000-0000000000e1', 3),
  ('20000000-0000-0000-0000-000000000b01', '20000000-0000-0000-0000-0000000000e2', 1);

insert into public.blocks (id, estate_id, rt_id, code) values
  ('20000000-0000-0000-0000-000000000ba1', '20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-000000000a01', 'A'),
  ('20000000-0000-0000-0000-000000000bc1', '20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-000000000a03', 'C'),
  ('20000000-0000-0000-0000-000000000bd1', '20000000-0000-0000-0000-0000000000e2', '20000000-0000-0000-0000-000000000b01', 'D');

insert into public.units (id, estate_id, block_id, rt_id, number, label) values
  ('20000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-000000000ba1', '20000000-0000-0000-0000-000000000a01', '3', 'A-3'),
  ('20000000-0000-0000-0000-000000000c12', '20000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-000000000bc1', '20000000-0000-0000-0000-000000000a03', '12', 'C-12'),
  ('20000000-0000-0000-0000-000000000d01', '20000000-0000-0000-0000-0000000000e2', '20000000-0000-0000-0000-000000000bd1', '20000000-0000-0000-0000-000000000b01', '1', 'D-1');

do $$
declare
  v_warga_c12 uuid;
  v_warga_a3 uuid;
  v_warga_d1 uuid;
  v_rt3 uuid;
  v_bendahara uuid;
  v_admin_e1 uuid;
begin
  v_warga_c12 := tests.create_user('c12@rls.test', '20000000-0000-0000-0000-0000000000e1');
  perform tests.make_resident(v_warga_c12, '20000000-0000-0000-0000-000000000c12', 'verified', true);

  v_warga_a3 := tests.create_user('a3@rls.test', '20000000-0000-0000-0000-0000000000e1');
  perform tests.make_resident(v_warga_a3, '20000000-0000-0000-0000-0000000000a3', 'verified', true);

  v_warga_d1 := tests.create_user('d1@rls.test', '20000000-0000-0000-0000-0000000000e2');
  perform tests.make_resident(v_warga_d1, '20000000-0000-0000-0000-000000000d01', 'verified', true);

  v_rt3 := tests.create_user('rt3@rls.test', '20000000-0000-0000-0000-0000000000e1', array['ketua_rt']::public.app_role[], '20000000-0000-0000-0000-000000000a03');
  v_bendahara := tests.create_user('bend@rls.test', '20000000-0000-0000-0000-0000000000e1', array['bendahara']::public.app_role[]);
  v_admin_e1 := tests.create_user('adm@rls.test', '20000000-0000-0000-0000-0000000000e1', array['super_admin']::public.app_role[]);

  perform set_config('test.warga_c12', v_warga_c12::text, true);
  perform set_config('test.rt3', v_rt3::text, true);
  perform set_config('test.bendahara', v_bendahara::text, true);
  perform set_config('test.admin_e1', v_admin_e1::text, true);
end $$;

-- Warga C-12 sees only 1 unit, 1 household, 1 resident
select tests.authenticate_as(current_setting('test.warga_c12')::uuid);
select is((select count(*) from public.units), 1::bigint, 'warga sees only own unit');
select is((select count(*) from public.households), 1::bigint, 'warga sees only own household');
select is((select count(*) from public.residents), 1::bigint, 'warga sees only own household residents');
select throws_ok(
  $$ insert into public.user_roles (estate_id, user_id, role) values ('20000000-0000-0000-0000-0000000000e1', auth.uid(), 'super_admin') $$,
  '42501',
  null,
  'warga cannot insert user_roles'
);
select throws_ok(
  $$ select * from private.resident_identities $$,
  '42501',
  null,
  'authenticated cannot select private.resident_identities'
);
select tests.clear_auth();

-- Ketua RT 03 sees only RT 03 residents, zero RT 01 residents
select tests.authenticate_as(current_setting('test.rt3')::uuid);
select is(
  (select count(*) from public.residents where rt_id = '20000000-0000-0000-0000-000000000a03'),
  1::bigint,
  'ketua_rt RT03 sees RT03 residents'
);
select is(
  (select count(*) from public.residents where rt_id = '20000000-0000-0000-0000-000000000a01'),
  0::bigint,
  'ketua_rt RT03 sees 0 RT01 residents'
);
select tests.clear_auth();

-- Bendahara cannot select residents directly
select tests.authenticate_as(current_setting('test.bendahara')::uuid);
select is((select count(*) from public.residents), 0::bigint, 'bendahara cannot read residents table');
select tests.clear_auth();

-- Super admin E1 sees 0 rows from E2
select tests.authenticate_as(current_setting('test.admin_e1')::uuid, 'aal2');
select is(
  (select count(*) from public.units where estate_id = '20000000-0000-0000-0000-0000000000e2'),
  0::bigint,
  'super_admin E1 sees 0 units from E2'
);
select is(
  (select count(*) from public.residents where estate_id = '20000000-0000-0000-0000-0000000000e2'),
  0::bigint,
  'super_admin E1 sees 0 residents from E2'
);
select tests.clear_auth();

-- Anon has zero select privilege on public tables
set local role anon;
select throws_ok(
  $$ select * from public.units $$,
  '42501',
  null,
  'anon cannot select public.units'
);
reset role;

select * from finish();
rollback;
