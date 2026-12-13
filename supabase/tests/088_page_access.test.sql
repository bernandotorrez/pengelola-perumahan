begin;
set search_path = public, extensions;
select plan(40);

-- Page denies are narrow-only, UI-level, validated and audited (D43). They never change what RLS or an RPC allows.

insert into public.estates (id, name, slug, short_code) values
  ('88000000-0000-4000-8000-000000000001', 'Estate 88', 'estate-88', 'E88');
select set_config('test.admin', tests.create_user('admin88@kir2.test', '88000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select set_config('test.bend', tests.create_user('bend88@kir2.test', '88000000-0000-4000-8000-000000000001', array['bendahara']::public.app_role[])::text, true);
select set_config('test.rw', tests.create_user('rw88@kir2.test', '88000000-0000-4000-8000-000000000001', array['ketua_rw']::public.app_role[])::text, true);
select set_config('test.member', tests.create_user('member88@kir2.test', '88000000-0000-4000-8000-000000000001')::text, true);

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok($$select public.set_page_access('bendahara', '/admin/kas', false)$$, 'deny a page for a role');
select lives_ok($$select public.set_page_access('bendahara', '/admin/kas', false)$$, 'denying again is idempotent');
select lives_ok($$select public.set_page_access('sekretaris', '/admin/kas/laporan', false)$$, 'deny another pair');
select lives_ok($$select public.set_page_access('bendahara', '/admin/halaman-baru-2', false)$$, 'a well-formed path the server does not know is accepted (the UI table is the source of paths)');
select tests.clear_auth();

select is((select count(*)::int from public.estate_page_denies), 3, 'three denies are stored');

-- Reading: any board role of the estate, in a stable order
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal1');
select results_eq($$select role::text, path from public.get_page_access_overrides()$$,
  $$values ('bendahara', '/admin/halaman-baru-2'), ('bendahara', '/admin/kas'), ('sekretaris', '/admin/kas/laporan')$$,
  'a board member reads the estate''s denies as [{role, path}] ordered by path then role');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.member')::uuid, 'aal2');
select throws_ok($$select * from public.get_page_access_overrides()$$, '42501', 'common.forbidden', 'a plain member cannot');
select tests.clear_auth();

-- A deny is UI-level only: the data layer still lets the role do its job
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok($$select public.update_finance_settings('{"ipl_due_day": 12}')$$, 'a denied page does not remove the role''s RPC rights');
select tests.clear_auth();

-- Allowing removes the deny
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok($$select public.set_page_access('bendahara', '/admin/kas', true)$$, 'allow removes the deny');
select lives_ok($$select public.set_page_access('bendahara', '/admin/kas', true)$$, 'allowing a page that is not denied is a no-op');
select lives_ok($$select public.set_page_access('bendahara', '/admin/kas/transaksi', true)$$, 'allow never creates anything (narrow-only)');
select tests.clear_auth();
select is((select count(*)::int from public.estate_page_denies where role = 'bendahara' and path = '/admin/kas'), 0, 'the deny is gone');
select is((select count(*)::int from public.estate_page_denies where path = '/admin/kas/transaksi'), 0, 'allow did not insert a row');

-- Validation
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok($$select public.set_page_access('super_admin', '/admin/kas', false)$$, '22023', 'rbac.protected_role', 'super_admin can never be denied');
select throws_ok($$select public.set_page_access('bendahara', '/admin', false)$$, '22023', 'rbac.protected_path', 'the dashboard cannot be denied');
select throws_ok($$select public.set_page_access('bendahara', '/admin/pengaturan/peran', false)$$, '22023', 'rbac.protected_path', 'the roles page cannot be denied');
select throws_ok($$select public.set_page_access('bendahara', '/admin/pengaturan/peran', true)$$, '22023', 'rbac.protected_path', 'nor touched at all');
select throws_ok($$select public.set_page_access('bendahara', '/admin/kas/', false)$$, '22023', 'rbac.invalid_path', 'a trailing slash is refused');
select throws_ok($$select public.set_page_access('bendahara', '/Admin/kas', false)$$, '22023', 'rbac.invalid_path', 'upper case is refused');
select throws_ok($$select public.set_page_access('bendahara', '/warga', false)$$, '22023', 'rbac.invalid_path', 'a path outside /admin is refused');
select throws_ok($$select public.set_page_access('bendahara', '/admin//kas', false)$$, '22023', 'rbac.invalid_path', 'an empty segment is refused');
select throws_ok($$select public.set_page_access('bendahara', '/admin/kas?x=1', false)$$, '22023', 'rbac.invalid_path', 'a query string is refused');
select throws_ok($$select public.set_page_access('bendahara', '/admin/../x', false)$$, '22023', 'rbac.invalid_path', 'dot segments are refused');
select throws_ok(format($$select public.set_page_access('bendahara', %L, false)$$, '/admin/' || repeat('a', 120)), '22023', 'rbac.invalid_path', 'an over-long path is refused');
select throws_ok($$select public.set_page_access(null, '/admin/kas', false)$$, 'P0001', 'common.invalid_input', 'null arguments are refused');
select throws_ok($$select public.set_page_access('bendahara', '/admin/kas', null)$$, 'P0001', 'common.invalid_input', 'a null flag is refused');
select tests.clear_auth();
select throws_ok($$insert into public.estate_page_denies (estate_id, role, path) values ('88000000-0000-4000-8000-000000000001', 'super_admin', '/admin/kas')$$,
  '23514', null, 'the table itself refuses a super_admin deny');
select throws_ok($$insert into public.estate_page_denies (estate_id, role, path) values ('88000000-0000-4000-8000-000000000001', 'bendahara', '/admin/pengaturan/peran')$$,
  '23514', null, 'and a roles-page deny');

-- Reset
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is(public.reset_page_access('sekretaris'), 1, 'reset one role removes only its denies and reports the count');
select is((select count(*)::int from public.estate_page_denies where role = 'bendahara'), 1, 'the other role keeps its deny');
select is(public.reset_page_access(), 1, 'reset with no role clears the rest');
select is(public.reset_page_access(), 0, 'and a reset with nothing to clear reports 0');
select tests.clear_auth();
select is((select count(*)::int from public.estate_page_denies), 0, 'back to the defaults');

-- Audit (before the cap test adds noise)
select is((select count(*)::int from public.audit_logs where action = 'rpc:set_page_access' and estate_id = '88000000-0000-4000-8000-000000000001'), 4,
  'three denies and one removal are audited; idempotent repeats and no-ops are not');
select is((select count(*)::int from public.audit_logs where action = 'rpc:reset_page_access' and estate_id = '88000000-0000-4000-8000-000000000001'
  and (new_data ->> 'removed')::int = 1), 2, 'both effective resets are audited with the removed count');
select is((select count(*)::int from public.audit_logs where action = 'rpc:set_page_access' and new_data = '{"role":"bendahara","path":"/admin/kas","allowed":false}'::jsonb), 1,
  'the audit row says what was denied');

-- Cap: 400 denies per estate
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok($$select count(public.set_page_access(r, '/admin/uji-' || i, false))
  from generate_series(1, 66) i, unnest(array['ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security','security']::public.app_role[]) r$$,
  'add 396 denies');
select lives_ok($$select count(public.set_page_access('security', '/admin/uji-lain-' || i, false)) from generate_series(1, 4) i$$, 'reach 400');
select throws_ok($$select public.set_page_access('security', '/admin/uji-lain-5', false)$$, 'P0001', 'rbac.too_many_denies', 'the 401st is refused');
select lives_ok($$select public.set_page_access('security', '/admin/uji-lain-1', true)$$, 'removing is still allowed at the cap');
select tests.clear_auth();

select * from finish();
rollback;
