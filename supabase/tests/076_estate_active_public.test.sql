begin;
set search_path = public, extensions;
select plan(26);

insert into public.estates (id, name, slug, short_code, city) values
  ('76000000-0000-4000-8000-000000000001', 'Estate Aktif', 'aktif-76', 'AKT76', 'Bekasi'),
  ('76000000-0000-4000-8000-000000000002', 'Estate Lain', 'lain-76', 'LAIN76', null);
select set_config('test.admin', tests.create_user('admin76@kir2.test', '76000000-0000-4000-8000-000000000001',
  array['super_admin']::public.app_role[])::text, true);
select set_config('test.member', tests.create_user('member76@kir2.test', '76000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.loner', tests.create_user('loner76@kir2.test')::text, true);

-- is_active and deactivated_at ------------------------------------------------------------------------
select is((select is_active from public.estates where slug = 'aktif-76'), true, 'estates are active by default');
select is((select deactivated_at from public.estates where slug = 'aktif-76'), null, 'no deactivation time while active');
update public.estates set is_active = false where slug = 'lain-76';
select ok((select deactivated_at is not null from public.estates where slug = 'lain-76'),
  'deactivating stamps deactivated_at');
update public.estates set is_active = true where slug = 'lain-76';
select is((select deactivated_at from public.estates where slug = 'lain-76'), null, 'reactivating clears deactivated_at');
update public.estates set is_active = false where slug = 'lain-76';

-- reserved subdomain labels --------------------------------------------------------------------------
select throws_ok($$insert into public.estates (name, slug, short_code) values ('Www', 'www', 'WWW76')$$,
  '23514', null, 'a reserved slug cannot be stored (www)');
select throws_ok($$insert into public.estates (name, slug, short_code) values ('Platform', 'platform', 'PLT76')$$,
  '23514', null, 'a reserved slug cannot be stored (platform)');

-- anon: no table access, but the public lookup works ----------------------------------------------------
set local role anon;
select throws_ok($$select count(*) from public.estates$$, '42501', null, 'anon cannot read estates directly');
select is(
  public.get_estate_public('aktif-76'),
  jsonb_build_object('slug', 'aktif-76', 'name', 'Estate Aktif', 'city', 'Bekasi', 'is_active', true),
  'anon can look an estate up by slug'
);
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.get_estate_public('aktif-76')) k),
  array['city', 'is_active', 'name', 'slug'],
  'the lookup exposes exactly slug, name, city, is_active'
);
select is((public.get_estate_public('lain-76') ->> 'is_active')::boolean, false, 'the lookup reports an inactive estate');
select is(public.get_estate_public('does-not-exist'), null, 'unknown slug returns null');
select is(public.get_estate_public('AKTIF-76'), null, 'uppercase slug is rejected');
select is(public.get_estate_public($$aktif-76' or '1'='1$$), null, 'injection-shaped slug returns null');
select is(public.get_estate_public(null), null, 'null slug returns null');
select throws_ok($$select public.get_my_estate_slug()$$, '42501', null, 'anon cannot call get_my_estate_slug');
reset role;

-- get_my_estate_slug -------------------------------------------------------------------------------------
select tests.authenticate_as(current_setting('test.member')::uuid);
select is(public.get_my_estate_slug(), 'aktif-76', 'a member gets their estate slug');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.loner')::uuid);
select is(public.get_my_estate_slug(), null, 'a user without an estate gets null');
select tests.clear_auth();

-- inactive estate: no estate claims ---------------------------------------------------------------------
select is(tests.build_claims(current_setting('test.admin')::uuid) ->> 'estate_id', '76000000-0000-4000-8000-000000000001',
  'an active estate user receives the estate claim');
select is((tests.build_claims(current_setting('test.admin')::uuid) ->> 'estate_inactive')::boolean, false,
  'estate_inactive is false for an active estate');
update public.estates set is_active = false where slug = 'aktif-76';
select is(tests.build_claims(current_setting('test.admin')::uuid) -> 'estate_id', 'null'::jsonb,
  'users of an inactive estate get no estate_id');
select is(tests.build_claims(current_setting('test.admin')::uuid) -> 'roles', '[]'::jsonb,
  'users of an inactive estate get no roles');
select is((tests.build_claims(current_setting('test.admin')::uuid) ->> 'estate_inactive')::boolean, true,
  'the claim says why: estate_inactive');
select tests.authenticate_as(current_setting('test.member')::uuid);
select is(public.get_my_estate_slug(), 'aktif-76', 'an inactive estate user can still learn where they belong');
select tests.clear_auth();
update public.estates set is_active = true where slug = 'aktif-76';
select is(tests.build_claims(current_setting('test.admin')::uuid) -> 'roles', '["super_admin"]'::jsonb,
  'reactivating restores the claims');

-- estates: an estate admin may edit contact data only ---------------------------------------------------
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok($$update public.estates set slug = 'dibajak' where slug = 'aktif-76'$$, '42501', null,
  'an estate admin cannot change the slug directly');
select throws_ok($$update public.estates set is_active = false where slug = 'aktif-76'$$, '42501', null,
  'an estate admin cannot deactivate the estate directly');
select tests.clear_auth();

select * from finish();
rollback;
