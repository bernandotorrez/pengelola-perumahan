begin;
set search_path = public, extensions;
select plan(9);

-- owner = warga C-12 ...111; neighbor = another verified house (C-1); moderator = sekretaris (MFA).
select set_config('test.p_unit', (select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
select set_config('test.p_other_unit', (select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'), true);
select set_config('test.p_owner', '11111111-1111-1111-1111-111111111111', true);
select set_config('test.p_neighbor', tests.create_user(
  'product-neighbor@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select tests.make_resident(current_setting('test.p_neighbor')::uuid, current_setting('test.p_other_unit')::uuid);
select set_config('test.p_moderator', tests.create_user(
  'product-secretary@kir2.test', '00000000-0000-0000-0000-000000000001', '{sekretaris}')::text, true);

select tests.authenticate_as(current_setting('test.p_owner')::uuid);
insert into public.businesses (id, estate_id, owner_id, unit_id, name, category, whatsapp)
values ('13000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001',
  auth.uid(), current_setting('test.p_unit')::uuid, 'Kue Sari', 'snacks_cakes', '6281200000001');

-- 1. The description is stored with the product
select lives_ok($$
  insert into public.business_products (id, estate_id, business_id, name, price, description)
  values ('13000000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000001',
    '13000000-0000-4000-8000-000000000001', 'Bolu pandan', 45000,
    'Bolu pandan 20 cm, tanpa pengawet, tahan 3 hari.')
$$, 'a product can carry a description');
select is(
  (select description from public.business_products where id = '13000000-0000-4000-8000-000000000011'),
  'Bolu pandan 20 cm, tanpa pengawet, tahan 3 hari.', 'the description is kept as written');
select lives_ok($$
  insert into public.business_products (id, estate_id, business_id, name)
  values ('13000000-0000-4000-8000-000000000012', '00000000-0000-0000-0000-000000000001',
    '13000000-0000-4000-8000-000000000001', 'Tanpa deskripsi')
$$, 'the description is optional');

-- 2. Shape
select throws_ok($$
  insert into public.business_products (estate_id, business_id, name, description)
  values ('00000000-0000-0000-0000-000000000001', '13000000-0000-4000-8000-000000000001', 'Terlalu panjang', repeat('a', 501))
$$, '23514', null, 'a description of 501 characters is refused');
select throws_ok($$
  insert into public.business_products (estate_id, business_id, name, description)
  values ('00000000-0000-0000-0000-000000000001', '13000000-0000-4000-8000-000000000001', 'Kosong', '   ')
$$, '23514', null, 'a blank description is refused (send null instead)');
select lives_ok($$
  update public.business_products set description = 'Diperbarui' where id = '13000000-0000-4000-8000-000000000011'
$$, 'the owner edits the description while the business is a draft');

-- 3. Once the listing is live, wording changes go back through moderation like the other product fields
select lives_ok($$ select public.submit_business_for_review('13000000-0000-4000-8000-000000000001') $$,
  'the owner submits the business');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.p_moderator')::uuid, 'aal2');
select public.moderate_business('13000000-0000-4000-8000-000000000001', 'active');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.p_owner')::uuid);
select throws_ok($$
  update public.business_products set description = 'Janji palsu tanpa moderasi' where id = '13000000-0000-4000-8000-000000000011'
$$, 'P0001', 'business.not_editable', 'an active listing cannot change a description without review');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.p_neighbor')::uuid);
select is(
  (select description from public.business_products where id = '13000000-0000-4000-8000-000000000011'),
  'Diperbarui', 'a resident reads the description of an active business product');
select tests.clear_auth();

select * from finish();
rollback;
