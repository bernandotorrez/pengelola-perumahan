begin;
set search_path = public, extensions;
select plan(61);

-- Every custom-role RPC is reserved for a fresh super_admin of the caller's own estate with MFA (D43).

create function tests.q(p_sql text) returns text language plpgsql security definer set search_path = ''
  as $$ declare r text; begin execute p_sql into r; return r; end $$;
create function tests.x(p_sql text) returns void language plpgsql security definer set search_path = ''
  as $$ begin execute p_sql; end $$;
grant execute on function tests.q(text), tests.x(text) to authenticated;

insert into public.estates (id, name, slug, short_code) values
  ('84000000-0000-4000-8000-000000000001', 'Estate 84', 'estate-84', 'E84');
select set_config('test.admin', tests.create_user('admin84@kir2.test', '84000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select set_config('test.rw', tests.create_user('rw84@kir2.test', '84000000-0000-4000-8000-000000000001', array['ketua_rw']::public.app_role[])::text, true);
select set_config('test.bend', tests.create_user('bend84@kir2.test', '84000000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[])::text, true);
select set_config('test.member', tests.create_user('member84@kir2.test', '84000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.platform', tests.create_user('platform84@satupagar.test')::text, true);
insert into public.platform_admins (user_id) values (current_setting('test.platform')::uuid);

-- Defaults: a fresh install (seed included) has no custom roles, no assignments, no denies, no tagged rows --------
select is((select count(*)::int from public.estate_roles), 0, 'no custom roles exist after seed');
select is((select count(*)::int from public.estate_role_assignments), 0, 'no custom role assignments exist after seed');
select is((select count(*)::int from public.estate_page_denies), 0, 'no page denies exist after seed');
select is((select count(*)::int from public.user_roles where source_estate_role_id is not null), 0, 'no tagged user_roles rows after seed');

-- A custom role to aim the RPCs at
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select set_config('test.role_id', public.create_estate_role('Wakil Bendahara', null, array['bendahara']::public.app_role[])::text, true);
select tests.clear_auth();

create temp table access_cases (stmt text);
insert into access_cases values
  ($$select public.create_estate_role('Peran Lain', null, array['sekretaris']::public.app_role[])$$),
  ($$select public.update_estate_role(current_setting('test.role_id')::uuid, 'Baru', null, array['bendahara']::public.app_role[])$$),
  ($$select public.delete_estate_role(current_setting('test.role_id')::uuid)$$),
  ($$select public.assign_estate_role(current_setting('test.member')::uuid, current_setting('test.role_id')::uuid)$$),
  ($$select public.revoke_estate_role(current_setting('test.member')::uuid, current_setting('test.role_id')::uuid)$$),
  ($$select * from public.list_estate_roles()$$),
  ($$select public.set_page_access('bendahara', '/admin/kas', false)$$),
  ($$select public.reset_page_access(null)$$);
grant select on access_cases to authenticated;

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(stmt, '42501', 'common.forbidden', 'ketua_rw refused: ' || stmt) from access_cases;
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(stmt, '42501', 'common.forbidden', 'bendahara refused: ' || stmt) from access_cases;
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select throws_ok(stmt, '42501', 'common.forbidden', 'platform_admin refused: ' || stmt) from access_cases;
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal1');
select throws_ok(stmt, '42501', 'common.forbidden', 'super_admin without MFA refused: ' || stmt) from access_cases;
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.member')::uuid, 'aal2');
select throws_ok(stmt, '42501', 'common.forbidden', 'member refused: ' || stmt) from access_cases;
select tests.clear_auth();

-- Nobody signed in at all
set local role anon;
select throws_ok($$select * from public.list_estate_roles()$$, '42501', null, 'anon cannot execute the RPCs');
reset role;

-- A super_admin whose role was revoked after the JWT was issued is refused (fresh check, not the claim)
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select tests.x(format($$update public.user_roles set revoked_at = now() where user_id = %L and role = 'super_admin'$$, current_setting('test.admin')));
select throws_ok($$select * from public.list_estate_roles()$$, '42501', 'common.forbidden', 'a stale super_admin claim is not enough');
select tests.clear_auth();
select tests.x(format($$update public.user_roles set revoked_at = null where user_id = %L and role = 'super_admin'$$, current_setting('test.admin')));

-- get_page_access_overrides: board roles only
select tests.authenticate_as(current_setting('test.member')::uuid, 'aal1');
select throws_ok($$select * from public.get_page_access_overrides()$$, '42501', 'common.forbidden', 'a member without a board role cannot read overrides');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');
select throws_ok($$select * from public.get_page_access_overrides()$$, '42501', 'common.forbidden', 'platform_admin cannot read overrides');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select is((select count(*)::int from public.get_page_access_overrides()), 0, 'a board role (no MFA needed) reads an empty override list by default');
select tests.clear_auth();

-- Tables are closed for writes; reads are for the estate's super_admin with MFA only -----------------------------
select ok(not has_table_privilege('authenticated', 'public.estate_roles', 'insert')
  and not has_table_privilege('authenticated', 'public.estate_roles', 'update')
  and not has_table_privilege('authenticated', 'public.estate_roles', 'delete'), 'estate_roles has no write grants');
select ok(not has_table_privilege('authenticated', 'public.estate_role_assignments', 'insert')
  and not has_table_privilege('authenticated', 'public.estate_role_assignments', 'update')
  and not has_table_privilege('authenticated', 'public.estate_role_assignments', 'delete'), 'assignments has no write grants');
select ok(not has_table_privilege('authenticated', 'public.estate_page_denies', 'insert')
  and not has_table_privilege('authenticated', 'public.estate_page_denies', 'update')
  and not has_table_privilege('authenticated', 'public.estate_page_denies', 'delete'), 'estate_page_denies has no write grants');
select ok(not has_table_privilege('anon', 'public.estate_roles', 'select')
  and not has_table_privilege('anon', 'public.estate_role_assignments', 'select')
  and not has_table_privilege('anon', 'public.estate_page_denies', 'select'), 'anon reads none of them');
select ok((select bool_and(relrowsecurity) from pg_class where oid in
  ('public.estate_roles'::regclass, 'public.estate_role_assignments'::regclass, 'public.estate_page_denies'::regclass)),
  'RLS is enabled on all three tables');
select is((select count(*)::int from pg_policies where tablename in ('estate_roles', 'estate_role_assignments', 'estate_page_denies')), 3,
  'one select policy each and no write policy');

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is((select count(*)::int from public.estate_roles), 1, 'the estate super_admin reads its custom roles');
select throws_ok($$insert into public.estate_roles (estate_id, name, base_roles) values ('84000000-0000-4000-8000-000000000001', 'Langsung', array['bendahara']::public.app_role[])$$,
  '42501', null, 'a direct insert is refused even for the super_admin');
select throws_ok($$delete from public.estate_roles$$, '42501', null, 'a direct delete is refused even for the super_admin');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal1');
select is((select count(*)::int from public.estate_roles), 0, 'without MFA the super_admin reads nothing');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select is((select count(*)::int from public.estate_roles), 0, 'ketua_rw reads no custom roles directly');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.member')::uuid, 'aal2');
select is((select count(*)::int from public.estate_role_assignments) + (select count(*)::int from public.estate_page_denies), 0,
  'a member reads no assignments or denies directly');
select tests.clear_auth();

select * from finish();
rollback;
