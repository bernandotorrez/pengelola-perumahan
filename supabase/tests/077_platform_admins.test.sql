begin;
set search_path = public, extensions;
select plan(16);

insert into public.estates (id, name, slug, short_code) values
  ('77000000-0000-4000-8000-000000000001', 'Estate Platform Uji', 'platform-uji-77', 'PLU77');
select set_config('test.platform', tests.create_user('platform77@satupagar.test')::text, true);
select set_config('test.resident', tests.create_user('resident77@kir2.test', '77000000-0000-4000-8000-000000000001',
  array['super_admin']::public.app_role[])::text, true);
select set_config('test.tenant', tests.create_user('tenant77@kir2.test', '77000000-0000-4000-8000-000000000001')::text, true);
insert into public.platform_admins (user_id) values (current_setting('test.platform')::uuid);

-- Table is closed to the API ---------------------------------------------------------------------------------
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.platform_admins'::regclass),
  'platform_admins has RLS enabled and forced');
select is((select count(*)::int from pg_policies where tablename = 'platform_admins'), 0,
  'platform_admins has no policy: API roles can neither read nor write it');
select ok(not has_table_privilege('authenticated', 'public.platform_admins', 'select')
  and not has_table_privilege('authenticated', 'public.platform_admins', 'insert')
  and not has_table_privilege('anon', 'public.platform_admins', 'select'),
  'no table privileges for anon or authenticated');
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select throws_ok($$select count(*) from public.platform_admins$$, '42501', null, 'a platform admin cannot read the table directly');
select throws_ok(format($$insert into public.platform_admins (user_id) values (%L)$$, current_setting('test.tenant')),
  '42501', null, 'nor add members');
select tests.clear_auth();

-- is_platform_admin ----------------------------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.platform')::uuid);
select is(public.is_platform_admin(), true, 'a platform admin is recognised');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.resident')::uuid, 'aal2');
select is(public.is_platform_admin(), false, 'an estate super_admin is not a platform admin');
select tests.clear_auth();
set local role anon;
select throws_ok($$select public.is_platform_admin()$$, '42501', null, 'anon cannot call is_platform_admin');
reset role;

-- A platform admin stays estate-less -------------------------------------------------------------------------------
select throws_ok(format($$insert into public.platform_admins (user_id) values (%L)$$, current_setting('test.resident')),
  'P0001', 'platform.admin_has_estate', 'an account that holds an estate role cannot become a platform admin');
select throws_ok(format($$insert into public.platform_admins (user_id) values (%L)$$, current_setting('test.tenant')),
  'P0001', 'platform.admin_has_estate', 'nor can an account that belongs to an estate');

select is(tests.build_claims(current_setting('test.platform')::uuid) -> 'estate_id', 'null'::jsonb,
  'platform admin claims carry no estate_id');
select is(tests.build_claims(current_setting('test.platform')::uuid) -> 'roles', '[]'::jsonb,
  'platform admin claims carry no roles');

-- Even if the guard were bypassed, the claims hook strips the estate ----------------------------------------------------
alter table public.platform_admins disable trigger platform_admins_guard;
insert into public.platform_admins (user_id) values (current_setting('test.resident')::uuid);
alter table public.platform_admins enable trigger platform_admins_guard;
select is(tests.build_claims(current_setting('test.resident')::uuid) -> 'estate_id', 'null'::jsonb,
  'the claims hook gives a platform admin no estate even when the profile still names one');
select is(tests.build_claims(current_setting('test.resident')::uuid) -> 'roles', '[]'::jsonb,
  'and no estate roles');
select is(tests.build_claims(current_setting('test.tenant')::uuid) ->> 'estate_id', '77000000-0000-4000-8000-000000000001',
  'ordinary estate members are unaffected');
select is((tests.build_claims(current_setting('test.platform')::uuid) ->> 'estate_inactive')::boolean, false,
  'an estate-less platform admin is not reported as inactive');

select * from finish();
rollback;
