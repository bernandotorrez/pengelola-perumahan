begin;
set search_path = public, extensions;
select plan(36);

select set_config('test.umkm_unit', (select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
select set_config('test.umkm_other_unit', (select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'), true);
select set_config('test.umkm_owner', '11111111-1111-1111-1111-111111111111', true);
select set_config('test.umkm_neighbor', tests.create_user(
  'umkm-neighbor@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select tests.make_resident(current_setting('test.umkm_neighbor')::uuid,
  current_setting('test.umkm_other_unit')::uuid);
select set_config('test.umkm_applicant', tests.create_user(
  'umkm-applicant@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select set_config('test.umkm_moderator', tests.create_user(
  'umkm-secretary@kir2.test', '00000000-0000-0000-0000-000000000001', '{sekretaris}')::text, true);
insert into public.estates (id, name, slug, short_code)
values ('34400000-0000-4000-8000-000000000001', 'Estate UMKM Lain', 'umkm-other', 'UMKM');
select set_config('test.umkm_outside', tests.create_user(
  'umkm-outside@kir2.test', '34400000-0000-4000-8000-000000000001', '{ketua_rw}')::text, true);
select set_config('test.umkm_photo',
  '00000000-0000-0000-0000-000000000001/umkm/34400000-0000-4000-8000-000000000002/34400000-0000-4000-8000-000000000005.jpg', true);

select ok(not has_table_privilege('anon', 'public.businesses', 'select'), 'anonymous directory access is denied');
select ok(not has_table_privilege('anon', 'public.business_products', 'select'), 'anonymous product access is denied');

select tests.authenticate_as(current_setting('test.umkm_applicant')::uuid);
select throws_ok($$
  insert into public.businesses (estate_id, owner_id, unit_id, name, category, whatsapp)
  values ('00000000-0000-0000-0000-000000000001', auth.uid(), current_setting('test.umkm_unit')::uuid,
    'Before verification', 'food_beverage', '6281200000000')
$$, '42501', null, 'unverified applicant cannot register a business');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_owner')::uuid);
select throws_ok($$
  insert into public.businesses (estate_id, owner_id, unit_id, name, category, whatsapp)
  values ('00000000-0000-0000-0000-000000000001', auth.uid(), current_setting('test.umkm_other_unit')::uuid,
    'Someone else''s unit', 'food_beverage', '6281200000000')
$$, '42501', null, 'owner must register under their verified occupied unit');
select lives_ok($$
  insert into public.businesses (id, estate_id, owner_id, unit_id, name, category, whatsapp)
  values ('34400000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001',
    auth.uid(), current_setting('test.umkm_unit')::uuid, 'Dapur Melati', 'food_beverage', '6281200000000')
$$, 'verified resident can create an owned draft');
select throws_ok($$
  update public.businesses set status = 'active' where id = '34400000-0000-4000-8000-000000000002'
$$, '42501', null, 'owner cannot publish directly');
select throws_ok($$
  update public.businesses set logo_path = 'outside/logo.jpg' where id = '34400000-0000-4000-8000-000000000002'
$$, '23514', null, 'owner cannot reference an arbitrary path');
select lives_ok($$
  insert into storage.objects (bucket_id, name, owner_id) values ('media', current_setting('test.umkm_photo'), auth.uid()::text)
$$, 'owner can upload media for the draft');
select lives_ok($$
  update public.businesses set logo_path = current_setting('test.umkm_photo')
  where id = '34400000-0000-4000-8000-000000000002'
$$, 'owner can attach uploaded media');
select throws_ok($$
  insert into public.business_products (estate_id, business_id, name)
  values ('34400000-0000-4000-8000-000000000001', '34400000-0000-4000-8000-000000000002', 'Wrong estate')
$$, '42501', null, 'product cannot reference a business in another estate');
select lives_ok($$
  insert into public.business_products (estate_id, business_id, name, price)
  select '00000000-0000-0000-0000-000000000001', '34400000-0000-4000-8000-000000000002',
    'Menu ' || item, 10000 from generate_series(1, 30) item
$$, 'owner can add up to 30 products');
select throws_ok($$
  insert into public.business_products (estate_id, business_id, name)
  values ('00000000-0000-0000-0000-000000000001', '34400000-0000-4000-8000-000000000002', 'Menu 31')
$$, 'P0001', 'business.product_limit', 'database enforces the product limit');
select lives_ok($$ select public.submit_business_for_review('34400000-0000-4000-8000-000000000002') $$,
  'owner can submit a draft for review');
with edited as (update public.businesses set name = 'Different business'
  where id = '34400000-0000-4000-8000-000000000002' returning id)
select is((select count(*) from edited), 0::bigint, 'pending business details cannot be edited directly');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_neighbor')::uuid);
select is((select count(*) from public.businesses where name = 'Dapur Melati'), 0::bigint, 'neighbor cannot read pending listing');
select is((select count(*) from public.business_products where business_id = '34400000-0000-4000-8000-000000000002'),
  0::bigint, 'neighbor cannot see pending products');
select is((select count(*) from storage.objects where name = current_setting('test.umkm_photo')),
  0::bigint, 'neighbor cannot access pending media');
select throws_ok($$ select public.moderate_business('34400000-0000-4000-8000-000000000002', 'active') $$,
  '42501', null, 'another resident cannot moderate');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_moderator')::uuid);
select throws_ok($$ select public.moderate_business('34400000-0000-4000-8000-000000000002', 'active') $$,
  '42501', null, 'moderator requires MFA');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_outside')::uuid, 'aal2');
select is((select count(*) from public.businesses where name = 'Dapur Melati'), 0::bigint, 'outside board cannot see listing');
select throws_ok($$ select public.moderate_business('34400000-0000-4000-8000-000000000002', 'active') $$,
  '42501', null, 'outside board cannot moderate listing');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_moderator')::uuid, 'aal2');
select is((select count(*) from public.businesses where status = 'pending_review'
  and id = '34400000-0000-4000-8000-000000000002'), 1::bigint, 'moderator sees the listings in review');
select throws_ok($$ select public.moderate_business('34400000-0000-4000-8000-000000000002', 'rejected', ' ') $$,
  'P0001', 'business.rejection_required', 'rejection requires a reason');
select lives_ok($$ select public.moderate_business('34400000-0000-4000-8000-000000000002', 'rejected', 'Perbarui deskripsi') $$,
  'MFA moderator can reject with a reason');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_owner')::uuid);
select is((select rejection_reason from public.businesses where id = '34400000-0000-4000-8000-000000000002'),
  'Perbarui deskripsi', 'owner sees the rejection reason');
select lives_ok($$ select public.submit_business_for_review('34400000-0000-4000-8000-000000000002') $$,
  'owner can resubmit a rejected business');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_moderator')::uuid, 'aal2');
select lives_ok($$ select public.moderate_business('34400000-0000-4000-8000-000000000002', 'active') $$,
  'MFA moderator can publish a pending listing');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_neighbor')::uuid);
select is((select name from public.businesses where search @@ plainto_tsquery('simple', 'melati') and category = 'food_beverage'),
  'Dapur Melati', 'resident sees searchable, categorized active listing');
select is((select count(*) from public.business_products where business_id = '34400000-0000-4000-8000-000000000002'),
  30::bigint, 'resident sees products for an active business');
select is((select count(*) from storage.objects where name = current_setting('test.umkm_photo')),
  1::bigint, 'resident can access attached media for an active business');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_applicant')::uuid);
select is((select count(*) from public.businesses where name = 'Dapur Melati'), 0::bigint, 'unverified account cannot see active listing');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_owner')::uuid);
select throws_ok($$ update public.business_products set name = 'Unreviewed product' where name = 'Menu 1' $$,
  'P0001', 'business.not_editable', 'owner cannot publish unreviewed product changes');
select lives_ok($$ update public.business_products set is_available = false where name = 'Menu 1' $$,
  'owner can update product availability while the business is active');
select lives_ok($$ select public.set_business_owner_status('34400000-0000-4000-8000-000000000002', 'inactive') $$,
  'owner can deactivate a listing');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.umkm_neighbor')::uuid);
select is((select count(*) from public.businesses where name = 'Dapur Melati'), 0::bigint, 'inactive business disappears from the directory');
select is((select count(*) from storage.objects where name = current_setting('test.umkm_photo')),
  0::bigint, 'inactive media also disappears from the directory');
select tests.clear_auth();

select * from finish();
rollback;
