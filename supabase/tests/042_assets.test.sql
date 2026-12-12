begin;
set search_path = public, extensions;
select plan(10);

insert into public.estates (id, name, slug, short_code)
values
  ('a5300000-0000-4000-8000-000000000001', 'Estate Test A', 'asset-catalogue-a', 'ASCA'),
  ('a5300000-0000-4000-8000-000000000002', 'Estate Test B', 'asset-catalogue-b', 'ASCB');
insert into public.rts (id, estate_id, number)
values ('a5300000-0000-4000-8000-000000000003', 'a5300000-0000-4000-8000-000000000001', 1);
insert into public.blocks (id, estate_id, rt_id, code)
values ('a5300000-0000-4000-8000-000000000004', 'a5300000-0000-4000-8000-000000000001', 'a5300000-0000-4000-8000-000000000003', 'A');
insert into public.units (id, estate_id, rt_id, block_id, number, label)
values ('a5300000-0000-4000-8000-000000000005', 'a5300000-0000-4000-8000-000000000001', 'a5300000-0000-4000-8000-000000000003', 'a5300000-0000-4000-8000-000000000004', '1', 'A-1');

select set_config('test.asset_resident', tests.create_user(
  'asset-resident@kir2.test', 'a5300000-0000-4000-8000-000000000001')::text, true);
select tests.make_resident(current_setting('test.asset_resident')::uuid, 'a5300000-0000-4000-8000-000000000005');
select set_config('test.asset_secretary', tests.create_user(
  'asset-secretary@kir2.test', 'a5300000-0000-4000-8000-000000000001', '{sekretaris}')::text, true);
select set_config('test.asset_other_user', tests.create_user(
  'asset-other-user@kir2.test', 'a5300000-0000-4000-8000-000000000002')::text, true);

insert into public.assets (estate_id, name, kind)
values
  ('a5300000-0000-4000-8000-000000000001', 'Kursi Uji', 'item'),
  ('a5300000-0000-4000-8000-000000000002', 'Balai Estate Lain', 'space');

select ok(not has_table_privilege('anon', 'public.assets', 'select'), 'anonymous users cannot read the catalogue');
select ok(not has_table_privilege('authenticated', 'public.assets', 'delete'), 'catalogue records can be deactivated');
select tests.authenticate_as(current_setting('test.asset_resident')::uuid, 'aal1');
select is((select array_agg(name) from public.assets), array['Kursi Uji'], 'residents see only their own estate');
select throws_ok(
  $$insert into public.assets(estate_id, name, kind)
    values ('a5300000-0000-4000-8000-000000000001', 'Warga Uji', 'item')$$,
  '42501', null, 'residents cannot create assets'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.asset_secretary')::uuid, 'aal1');
select throws_ok(
  $$insert into public.assets(estate_id, name, kind)
    values ('a5300000-0000-4000-8000-000000000001', 'Tanpa MFA', 'item')$$,
  '42501', null, 'asset management requires MFA'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.asset_secretary')::uuid, 'aal2');
select lives_ok(
  $$insert into public.assets(estate_id, name, kind, pic_user_id)
    values ('a5300000-0000-4000-8000-000000000001', 'Tenda Uji', 'item', current_setting('test.asset_resident')::uuid)$$,
  'secretary can register an asset and assign a local PIC'
);
select throws_ok(
  $$update public.assets set pic_user_id = current_setting('test.asset_other_user')::uuid where name = 'Tenda Uji'$$,
  'P0001', 'common.invalid_input', 'PIC must belong to the asset estate'
);
select throws_ok(
  $$update public.assets set photo_paths = array['another-estate/assets/asset/image.jpg'] where name = 'Tenda Uji'$$,
  'P0001', 'common.invalid_input', 'asset photographs must come from the asset folder'
);
select throws_ok(
  $$insert into public.assets(estate_id, name, kind, total_quantity)
    values ('a5300000-0000-4000-8000-000000000001', 'Ruangan Uji', 'space', 2)$$,
  '23514', null, 'a space has exactly one unit'
);
with changed as (
  update public.assets set is_active = false where name = 'Tenda Uji' returning is_active
)
select is((select is_active from changed), false, 'secretary can deactivate a catalogue item');

select * from finish();
rollback;
