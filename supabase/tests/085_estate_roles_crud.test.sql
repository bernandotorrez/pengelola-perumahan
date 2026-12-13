begin;
set search_path = public, extensions;
select plan(33);

-- Creating, renaming and validating custom roles (D43). Bundles never hold super_admin, and an invalid shape is
-- refused by both the RPC and the table constraints.

insert into public.estates (id, name, slug, short_code) values
  ('85000000-0000-4000-8000-000000000001', 'Estate 85', 'estate-85', 'E85'),
  ('85000000-0000-4000-8000-000000000002', 'Estate 85 Lain', 'estate-85-lain', 'E85B');
select set_config('test.admin', tests.create_user('admin85@kir2.test', '85000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select set_config('test.admin2', tests.create_user('admin85b@kir2.test', '85000000-0000-4000-8000-000000000002', array['super_admin']::public.app_role[])::text, true);

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');

select lives_ok($$select public.create_estate_role('  Wakil Bendahara  ', 'Membantu bendahara', array['bendahara']::public.app_role[])$$, 'create a custom role');
select is((select name from public.list_estate_roles()), 'Wakil Bendahara', 'the name is trimmed');
select is((select base_roles from public.list_estate_roles() where name = 'Wakil Bendahara'), array['bendahara']::public.app_role[], 'bundle stored');
select is((select holder_count from public.list_estate_roles() where name = 'Wakil Bendahara'), 0, 'no holders yet');
select is((select holders from public.list_estate_roles() where name = 'Wakil Bendahara'), '[]'::jsonb, 'holders is an empty array, not null');

select throws_ok($$select public.create_estate_role('wakil BENDAHARA', null, array['sekretaris']::public.app_role[])$$,
  '23505', 'rbac.name_taken', 'names are unique per estate, ignoring case');
select throws_ok($$select public.create_estate_role('Tanpa Peran', null, array[]::public.app_role[])$$,
  '22023', 'rbac.invalid_base_roles', 'an empty bundle is refused');
select throws_ok($$select public.create_estate_role('Tanpa Peran', null, null)$$,
  '22023', 'rbac.invalid_base_roles', 'a null bundle is refused');
select throws_ok($$select public.create_estate_role('Isi Null', null, array['bendahara', null]::public.app_role[])$$,
  '22023', 'rbac.invalid_base_roles', 'a bundle with a null element is refused');
select throws_ok($$select public.create_estate_role('Naik Pangkat', null, array['super_admin']::public.app_role[])$$,
  '22023', 'rbac.super_admin_not_allowed', 'super_admin cannot be bundled');
select throws_ok($$select public.create_estate_role('Naik Pangkat', null, array['bendahara', 'super_admin']::public.app_role[])$$,
  '22023', 'rbac.super_admin_not_allowed', 'super_admin cannot hide inside a larger bundle');
select throws_ok($$select public.create_estate_role('Warga', null, array['warga']::public.app_role[])$$,
  '22P02', 'invalid input value for enum app_role: "warga"', 'warga is derived and not assignable');
select throws_ok($$select public.create_estate_role('A', null, array['bendahara']::public.app_role[])$$,
  '22023', 'rbac.invalid_name', 'a one-character name is refused');
select throws_ok(format($$select public.create_estate_role(%L, null, array['bendahara']::public.app_role[])$$, repeat('x', 61)),
  '22023', 'rbac.invalid_name', 'a 61-character name is refused');
select throws_ok(format($$select public.create_estate_role('Deskripsi Panjang', %L, array['bendahara']::public.app_role[])$$, repeat('x', 301)),
  '22023', 'rbac.invalid_description', 'a 301-character description is refused');

select lives_ok($$select public.create_estate_role('Dua Tugas', '   ', array['sekretaris', 'bendahara', 'sekretaris']::public.app_role[])$$,
  'duplicates inside a bundle are collapsed');
select is((select base_roles from public.list_estate_roles() where name = 'Dua Tugas'), array['bendahara', 'sekretaris']::public.app_role[],
  'the bundle is stored sorted and distinct');
select is((select description from public.list_estate_roles() where name = 'Dua Tugas'), null, 'a blank description is stored as null');

-- update ------------------------------------------------------------------------------------------------------
select set_config('test.role_id', (select id::text from public.list_estate_roles() where name = 'Dua Tugas'), true);
select lives_ok(format($$select public.update_estate_role(%L, 'Tiga Tugas', 'Deskripsi baru', array['bendahara','sekretaris','security']::public.app_role[])$$, current_setting('test.role_id')),
  'update name, description and bundle');
select is((select name || '|' || description || '|' || cardinality(base_roles) from public.list_estate_roles() where id = current_setting('test.role_id')::uuid),
  'Tiga Tugas|Deskripsi baru|3', 'the update is stored');
select throws_ok(format($$select public.update_estate_role(%L, 'wakil bendahara', null, array['bendahara']::public.app_role[])$$, current_setting('test.role_id')),
  '23505', 'rbac.name_taken', 'a rename cannot collide with another role');
select lives_ok(format($$select public.update_estate_role(%L, 'TIGA TUGAS', null, array['bendahara']::public.app_role[])$$, current_setting('test.role_id')),
  'a role may change the case of its own name');
select throws_ok(format($$select public.update_estate_role(%L, 'Naik', null, array['super_admin']::public.app_role[])$$, current_setting('test.role_id')),
  '22023', 'rbac.super_admin_not_allowed', 'an update cannot add super_admin either');
select throws_ok($$select public.update_estate_role(gen_random_uuid(), 'Tidak Ada', null, array['bendahara']::public.app_role[])$$,
  'P0001', 'common.not_found', 'updating an unknown role is not found');
select throws_ok($$select public.delete_estate_role(gen_random_uuid())$$, 'P0001', 'common.not_found', 'deleting an unknown role is not found');

-- Cap per estate: 2 roles now, so 28 more reach 30, and the 31st is refused
select lives_ok($$select count(public.create_estate_role('Peran ' || i, null, array['security']::public.app_role[])) from generate_series(1, 28) i$$,
  'fill the estate up to 30 custom roles');
select throws_ok($$select public.create_estate_role('Peran Terakhir', null, array['security']::public.app_role[])$$,
  'P0001', 'rbac.too_many_roles', 'a 31st custom role is refused');
select tests.clear_auth();

-- The same name is free in another estate
select tests.authenticate_as(current_setting('test.admin2')::uuid, 'aal2');
select lives_ok($$select public.create_estate_role('Wakil Bendahara', null, array['bendahara']::public.app_role[])$$,
  'another estate may use the same name');
select tests.clear_auth();

-- Table constraints hold even for a writer that skips the RPCs
select throws_ok($$insert into public.estate_roles (estate_id, name, base_roles) values ('85000000-0000-4000-8000-000000000001', 'Constraint 1', array['super_admin']::public.app_role[])$$,
  '23514', null, 'the table refuses super_admin in a bundle');
select throws_ok($$insert into public.estate_roles (estate_id, name, base_roles) values ('85000000-0000-4000-8000-000000000001', 'Constraint 2', array['bendahara', 'bendahara']::public.app_role[])$$,
  '23514', null, 'the table refuses duplicate roles in a bundle');
select throws_ok($$insert into public.estate_roles (estate_id, name, base_roles) values ('85000000-0000-4000-8000-000000000001', 'Constraint 3', array[]::public.app_role[])$$,
  '23514', null, 'the table refuses an empty bundle');

-- Audit
select is((select count(*)::int from public.audit_logs where action = 'rpc:create_estate_role' and estate_id = '85000000-0000-4000-8000-000000000001'),
  30, 'every create is audited (30 in the estate)');
select is((select count(*)::int from public.audit_logs where action = 'rpc:update_estate_role' and record_id = current_setting('test.role_id')::uuid), 2,
  'both successful updates are audited with old and new data');

select * from finish();
rollback;
