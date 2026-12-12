begin;
set search_path = public, extensions;
select plan(12);

insert into public.estates (id, name, slug, short_code)
values ('a5000000-0000-4000-8000-000000000001', 'Estate Fasilitas A', 'facility-a', 'FACA'),
  ('a5000000-0000-4000-8000-000000000002', 'Estate Fasilitas B', 'facility-b', 'FACB');
insert into public.rts (id, estate_id, number)
values ('a5000000-0000-4000-8000-000000000003', 'a5000000-0000-4000-8000-000000000001', 1),
  ('a5000000-0000-4000-8000-000000000013', 'a5000000-0000-4000-8000-000000000002', 1);
insert into public.blocks (id, estate_id, rt_id, code)
values ('a5000000-0000-4000-8000-000000000004', 'a5000000-0000-4000-8000-000000000001', 'a5000000-0000-4000-8000-000000000003', 'A'),
  ('a5000000-0000-4000-8000-000000000014', 'a5000000-0000-4000-8000-000000000002', 'a5000000-0000-4000-8000-000000000013', 'B');

select set_config('test.fac_secretary', tests.create_user('fac-secretary@kir2.test',
  'a5000000-0000-4000-8000-000000000001', '{sekretaris}')::text, true);
select set_config('test.fac_guard', tests.create_user('fac-guard@kir2.test',
  'a5000000-0000-4000-8000-000000000001', '{security}')::text, true);
select set_config('test.fac_resident', tests.create_user('fac-resident@kir2.test',
  'a5000000-0000-4000-8000-000000000001')::text, true);
select set_config('test.fac_foreign_board', tests.create_user('fac-foreign@kir2.test',
  'a5000000-0000-4000-8000-000000000002', '{sekretaris}')::text, true);

insert into public.facilities (id, estate_id, name, type)
values ('a5000000-0000-4000-8000-000000000021', 'a5000000-0000-4000-8000-000000000001', 'Taman Utama', 'park'),
  ('a5000000-0000-4000-8000-000000000022', 'a5000000-0000-4000-8000-000000000002', 'Taman Estate Lain', 'park');

select ok(not has_table_privilege('anon', 'public.facilities', 'select'), 'anonymous users cannot read facilities');
select ok(not has_table_privilege('authenticated', 'public.facilities', 'delete'), 'facilities are deactivated, never deleted');

select tests.authenticate_as(current_setting('test.fac_resident')::uuid, 'aal1');
select is((select count(*) from public.facilities), 0::bigint, 'residents cannot read the facility register');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.fac_guard')::uuid, 'aal1');
select is((select array_agg(name) from public.facilities), array['Taman Utama'], 'security reads only its own estate');
select throws_ok(
  $$insert into public.facilities(estate_id, name, type) values ('a5000000-0000-4000-8000-000000000001', 'Pos Baru', 'security_post')$$,
  '42501', null, 'security cannot create facilities');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.fac_secretary')::uuid, 'aal1');
select throws_ok(
  $$insert into public.facilities(estate_id, name, type) values ('a5000000-0000-4000-8000-000000000001', 'Tanpa MFA', 'gate')$$,
  '42501', null, 'managing facilities requires MFA');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.fac_secretary')::uuid, 'aal2');
select lives_ok(
  $$insert into public.facilities(estate_id, name, type, block_id, condition)
    values ('a5000000-0000-4000-8000-000000000001', 'Gerbang Blok A', 'gate', 'a5000000-0000-4000-8000-000000000004', 'needs_attention')$$,
  'the secretary can register a facility in a block');
select throws_ok(
  $$insert into public.facilities(estate_id, name, type, block_id)
    values ('a5000000-0000-4000-8000-000000000001', 'Blok Asing', 'gate', 'a5000000-0000-4000-8000-000000000014')$$,
  'P0001', 'common.invalid_input', 'a facility block must belong to the estate');
select throws_ok(
  $$insert into public.facilities(estate_id, name, type)
    values ('a5000000-0000-4000-8000-000000000002', 'Estate Lain', 'gate')$$,
  '42501', null, 'a facility cannot be created for another estate');
select throws_ok(
  $$update public.facilities set photo_paths = array['elsewhere/foto.jpg'] where name = 'Taman Utama'$$,
  'P0001', 'common.invalid_input', 'photographs must come from the facility folder');
select lives_ok(
  $$update public.facilities set condition = 'broken', is_active = false where name = 'Taman Utama'$$,
  'the secretary can change condition and deactivate');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.fac_foreign_board')::uuid, 'aal2');
select is((select count(*) from public.facilities where name = 'Taman Utama'), 0::bigint,
  'another estate cannot read the facility');

select * from finish();
rollback;
