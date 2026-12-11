begin;
set search_path = public, extensions;
select plan(24);

insert into public.estates (id, name, slug, short_code)
values ('21500000-0000-0000-0000-000000000002', 'Estate Uji CCTV', 'cctv-test', 'CCTV');
insert into public.rts (id, estate_id, number)
values ('21500000-0000-0000-0000-000000000003', '21500000-0000-0000-0000-000000000002', 1);
insert into public.blocks (id, estate_id, rt_id, code)
values ('21500000-0000-0000-0000-000000000004', '21500000-0000-0000-0000-000000000002',
        '21500000-0000-0000-0000-000000000003', 'Z');

insert into public.cctv_cameras (estate_id, name, visibility, device_serial, channel_no, sort_order, is_active)
values
  ('00000000-0000-0000-0000-000000000001', 'Gerbang Utama', 'public', 'TEST-SERIAL', 2, 1, true),
  ('00000000-0000-0000-0000-000000000001', 'Pos Utama', 'internal', 'TEST-INTERNAL', 1, 0, true),
  ('00000000-0000-0000-0000-000000000001', 'Kamera Nonaktif', 'public', null, null, 2, false),
  ('21500000-0000-0000-0000-000000000002', 'Kamera Estate Lain', 'public', null, null, 0, true);

select ok(not has_table_privilege('anon', 'public.cctv_cameras', 'select'), 'anon has no table read grant');
select ok(not has_function_privilege('anon', 'public.list_cameras()', 'execute'), 'anon cannot call camera directory');

select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select is((select count(*)::int from public.cctv_cameras), 0, 'resident cannot read the base table');
select is((select array_agg(name) from public.list_cameras()), array['Gerbang Utama'], 'resident sees only active public cameras in their estate');
select ok((select not (to_jsonb(c) ? 'device_serial') from public.list_cameras() c), 'directory never returns the serial');
select is((select channel_no::int from public.list_cameras()), 2, 'directory provides the channel for manual selection');
select is((select count(*)::int from public.list_cameras_for_admin()), 0, 'resident cannot read the administration directory');
select throws_ok(
  $$insert into public.cctv_cameras(estate_id, name) values ('00000000-0000-0000-0000-000000000001', 'Blocked')$$,
  '42501', null, 'resident cannot create cameras'
);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111112', 'aal1');
select is((select count(*)::int from public.list_cameras()), 0, 'unverified applicant cannot see public cameras');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select is((select array_agg(name) from public.list_cameras()), array['Pos Utama', 'Gerbang Utama'], 'security sees active internal and public cameras ordered by display order');
select is((select count(*)::int from public.cctv_cameras), 3, 'security table reads stay in the estate');
select throws_ok(
  $$select device_serial from public.cctv_cameras$$,
  '42501', null, 'security cannot read serials from the table'
);
select is((select count(*)::int from public.list_cameras_for_admin()), 0, 'security cannot read the administration directory');
with changed as (delete from public.cctv_cameras returning id) select is((select count(*)::int from changed), 0, 'security cannot remove cameras');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal1');
select is((select count(*)::int from public.list_cameras_for_admin()), 0, 'management data requires MFA');
select throws_ok(
  $$insert into public.cctv_cameras(estate_id, name) values ('00000000-0000-0000-0000-000000000001', 'No MFA')$$,
  '42501', null, 'secretary must complete MFA before writing'
);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select is((select count(*)::int from public.list_cameras_for_admin()), 3, 'board can see inactive cameras and only their estate in administration');
select is((select device_serial from public.list_cameras_for_admin() where name = 'Gerbang Utama'), 'TEST-SERIAL', 'board can see serial after MFA');
select throws_ok(
  $$insert into public.cctv_cameras(estate_id, name) values ('21500000-0000-0000-0000-000000000002', 'Other estate')$$,
  '42501', null, 'secretary cannot create a camera in another estate'
);
select throws_ok(
  $$insert into public.cctv_cameras(estate_id, name, block_id) values ('00000000-0000-0000-0000-000000000001', 'Other block', '21500000-0000-0000-0000-000000000004')$$,
  '23503', null, 'camera cannot be assigned to a block from another estate'
);
select throws_ok(
  $$insert into public.cctv_cameras(estate_id, name, web_link) values ('00000000-0000-0000-0000-000000000001', 'Credentials', 'https://name:password@example.test/')$$,
  '23514', null, 'links cannot store URL credentials'
);
select lives_ok(
  $$insert into public.cctv_cameras(estate_id, name, device_serial) values ('00000000-0000-0000-0000-000000000001', 'Camera CRUD', 'SERIAL-CRUD')$$,
  'secretary can create a camera'
);
with changed as (
  update public.cctv_cameras set visibility = 'public' where name = 'Camera CRUD' returning visibility
)
select is((select visibility::text from changed), 'public', 'secretary can edit a camera');
with deleted as (
  delete from public.cctv_cameras where name = 'Camera CRUD' returning id
)
select is((select count(*)::int from deleted), 1, 'secretary can remove a camera');

select * from finish();
rollback;
