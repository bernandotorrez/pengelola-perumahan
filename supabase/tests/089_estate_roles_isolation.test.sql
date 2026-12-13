begin;
set search_path = public, extensions;
select plan(23);

-- Two estates with the same custom role name, assignments and denies: neither admin can see or change the other's.

insert into public.estates (id, name, slug, short_code) values
  ('89000000-0000-4000-8000-000000000001', 'Estate 89 A', 'estate-89-a', 'E89A'),
  ('89000000-0000-4000-8000-000000000002', 'Estate 89 B', 'estate-89-b', 'E89B');
select set_config('test.admin_a', tests.create_user('admin89a@kir2.test', '89000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select set_config('test.admin_b', tests.create_user('admin89b@kir2.test', '89000000-0000-4000-8000-000000000002', array['super_admin']::public.app_role[])::text, true);
select set_config('test.rw_b', tests.create_user('rw89b@kir2.test', '89000000-0000-4000-8000-000000000002', array['ketua_rw']::public.app_role[])::text, true);
select set_config('test.user_a', tests.create_user('user89a@kir2.test', '89000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.user_b', tests.create_user('user89b@kir2.test', '89000000-0000-4000-8000-000000000002')::text, true);

select tests.authenticate_as(current_setting('test.admin_a')::uuid, 'aal2');
select set_config('test.role_a', public.create_estate_role('Wakil Bendahara', null, array['bendahara']::public.app_role[])::text, true);
select public.assign_estate_role(current_setting('test.user_a')::uuid, current_setting('test.role_a')::uuid);
select public.set_page_access('bendahara', '/admin/kas', false);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.admin_b')::uuid, 'aal2');
select set_config('test.role_b', public.create_estate_role('Wakil Bendahara', null, array['sekretaris']::public.app_role[])::text, true);
select public.assign_estate_role(current_setting('test.user_b')::uuid, current_setting('test.role_b')::uuid);
select public.set_page_access('sekretaris', '/admin/kas/laporan', false);
select tests.clear_auth();

-- Reads
select tests.authenticate_as(current_setting('test.admin_b')::uuid, 'aal2');
select is((select array_agg(id) from public.list_estate_roles()), array[current_setting('test.role_b')::uuid], 'list returns only the caller''s estate');
select is((select count(*)::int from public.estate_roles) + (select count(*)::int from public.estate_role_assignments) + (select count(*)::int from public.estate_page_denies), 3,
  'direct reads (RLS) see one role, one assignment and one deny: the caller''s own');
select is((select count(*)::int from public.estate_roles where estate_id = '89000000-0000-4000-8000-000000000001'), 0, 'asking for the other estate by id returns nothing');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.rw_b')::uuid, 'aal1');
select results_eq($$select role::text, path from public.get_page_access_overrides()$$, $$values ('sekretaris', '/admin/kas/laporan')$$,
  'a board member reads only their own estate''s denies');
select tests.clear_auth();

-- Writes by B aimed at A's objects
select tests.authenticate_as(current_setting('test.admin_b')::uuid, 'aal2');
select throws_ok(format($$select public.update_estate_role(%L, 'Dibajak', null, array['security']::public.app_role[])$$, current_setting('test.role_a')),
  'P0001', 'common.not_found', 'B cannot update A''s role');
select throws_ok(format($$select public.delete_estate_role(%L)$$, current_setting('test.role_a')), 'P0001', 'common.not_found', 'B cannot delete A''s role');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.user_b'), current_setting('test.role_a')),
  'P0001', 'common.not_found', 'B cannot assign A''s role to its own user');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.user_a'), current_setting('test.role_b')),
  'P0001', 'rbac.user_not_found', 'B cannot assign its role to A''s user');
select throws_ok(format($$select public.assign_estate_role(%L, %L)$$, current_setting('test.user_a'), current_setting('test.role_a')),
  'P0001', 'common.not_found', 'nor A''s role to A''s user');
select throws_ok(format($$select public.revoke_estate_role(%L, %L)$$, current_setting('test.user_a'), current_setting('test.role_a')),
  'P0001', 'common.not_found', 'B cannot revoke A''s assignment');
select lives_ok($$select public.set_page_access('bendahara', '/admin/kas', true)$$, 'B allowing a path A denied only affects B');
select is(public.reset_page_access('bendahara'), 0, 'B''s reset for the role A denied removes nothing of B''s');
select tests.clear_auth();

-- A is untouched
select is((select name || '|' || cardinality(base_roles) from public.estate_roles where id = current_setting('test.role_a')::uuid), 'Wakil Bendahara|1', 'A''s role is unchanged');
select is((select count(*)::int from public.estate_role_assignments where estate_role_id = current_setting('test.role_a')::uuid), 1, 'A''s assignment stands');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.user_a')::uuid and role = 'bendahara' and revoked_at is null
  and source_estate_role_id = current_setting('test.role_a')::uuid), 1, 'A''s materialised row stands');
select is((select count(*)::int from public.estate_page_denies where estate_id = '89000000-0000-4000-8000-000000000001'), 1, 'A''s deny stands');

-- B removing everything of its own leaves A alone
select tests.authenticate_as(current_setting('test.admin_b')::uuid, 'aal2');
select public.delete_estate_role(current_setting('test.role_b')::uuid);
select public.reset_page_access();
select tests.clear_auth();
select is((select count(*)::int from public.estate_roles where estate_id = '89000000-0000-4000-8000-000000000002'), 0, 'B deleted its own role');
select is((select count(*)::int from public.estate_roles where estate_id = '89000000-0000-4000-8000-000000000001'), 1, 'A still has its role');
select is((select count(*)::int from public.estate_page_denies where estate_id = '89000000-0000-4000-8000-000000000001'), 1, 'A still has its deny');
select is((select count(*)::int from public.user_roles where user_id = current_setting('test.user_a')::uuid and revoked_at is null), 1, 'A''s holder still has the role');

-- Audit rows carry the right estate
select is((select count(*)::int from public.audit_logs where action like 'rpc:%estate_role' and estate_id is distinct from '89000000-0000-4000-8000-000000000001'
  and estate_id is distinct from '89000000-0000-4000-8000-000000000002'), 0, 'every audit row has one of the two estates');
select is((select count(*)::int from public.audit_logs where action in ('rpc:create_estate_role', 'rpc:assign_estate_role') and estate_id = '89000000-0000-4000-8000-000000000001'), 2,
  'A''s audit shows exactly A''s own two actions');

-- The composite keys stop a cross-estate row even for a writer that skips the RPCs
select throws_ok(format($$insert into public.estate_role_assignments (estate_id, estate_role_id, user_id) values ('89000000-0000-4000-8000-000000000002', %L, %L)$$,
  current_setting('test.role_a'), current_setting('test.user_b')), '23503', null, 'an assignment cannot pair estate B with A''s role');

select * from finish();
rollback;
