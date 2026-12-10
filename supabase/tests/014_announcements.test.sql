begin;
set search_path = public, extensions;
select plan(8);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
  v_rt1_head uuid;
  v_sek uuid;
  v_koord uuid;
  v_warga_c12 uuid;
  v_a_rt1 uuid := gen_random_uuid();
  v_a_pin1 uuid := gen_random_uuid();
  v_a_all uuid := gen_random_uuid();
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;

  v_rt1_head := tests.create_user('ann-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_sek := tests.create_user('ann-sek@kir2.test', v_estate, array['sekretaris']::public.app_role[]);
  v_koord := tests.create_user('ann-koord@kir2.test', v_estate, array['koordinator_security']::public.app_role[]);
  v_warga_c12 := '11111111-1111-1111-1111-111111111111'; -- RT 03

  perform set_config('test.rt1', v_rt1::text, true);
  perform set_config('test.rt3', v_rt3::text, true);
  perform set_config('test.rt1_head', v_rt1_head::text, true);
  perform set_config('test.sek', v_sek::text, true);
  perform set_config('test.koord', v_koord::text, true);
  perform set_config('test.warga', v_warga_c12::text, true);
  perform set_config('test.a_rt1', v_a_rt1::text, true);
  perform set_config('test.a_pin1', v_a_pin1::text, true);
  perform set_config('test.a_all', v_a_all::text, true);
end $$;

-- 1. Ketua RT cannot create estate-wide ('all') announcement
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select throws_ok(
  $$ insert into public.announcements (estate_id, title, body_md, audience_type)
     values ('00000000-0000-0000-0000-000000000001', 'Semua Warga', 'Halo semua', 'all') $$,
  '42501',
  null,
  'ketua_rt blocked from creating audience_type = all announcement'
);

-- 2. Ketua RT01 can create and publish RT01-scoped announcement
insert into public.announcements (id, estate_id, title, body_md, audience_type, audience_rt_ids)
values (
  current_setting('test.a_rt1')::uuid,
  '00000000-0000-0000-0000-000000000001',
  'Rapat RT 01',
  'Agenda kerja bakti RT 01',
  'rts',
  array[current_setting('test.rt1')::uuid]
);
select public.publish_announcement(current_setting('test.a_rt1')::uuid);
select is(
  (select status::text from public.announcements where id = current_setting('test.a_rt1')::uuid),
  'published',
  'ketua_rt01 publishes RT01 announcement'
);

-- 3. koordinator_security can only create category = 'security'
select tests.authenticate_as(current_setting('test.koord')::uuid, 'aal2');
select throws_ok(
  $$ insert into public.announcements (estate_id, title, body_md, category, audience_type)
     values ('00000000-0000-0000-0000-000000000001', 'Bukan Keamanan', 'Isi', 'finance', 'all') $$,
  '42501',
  null,
  'koordinator_security blocked from non-security category'
);

-- 4. RT03 resident does NOT see RT01 announcement
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select count(*)::int from public.announcements where id = current_setting('test.a_rt1')::uuid),
  0,
  'RT03 resident cannot see RT01-only announcement'
);

-- 5 & 6. Sekretaris publishes 4th pinned announcement -> oldest automatically unpinned, leaving 3 pinned
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
insert into public.announcements (id, estate_id, title, body_md, audience_type, is_pinned, pinned_at, status, published_at) values
  (current_setting('test.a_pin1')::uuid, '00000000-0000-0000-0000-000000000001', 'Pin 1', 'Body 1', 'all', true, now() - interval '4 hours', 'published', now() - interval '4 hours'),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'Pin 2', 'Body 2', 'all', true, now() - interval '3 hours', 'published', now() - interval '3 hours'),
  (gen_random_uuid(), '00000000-0000-0000-0000-000000000001', 'Pin 3', 'Body 3', 'all', true, now() - interval '2 hours', 'published', now() - interval '2 hours');

insert into public.announcements (id, estate_id, title, body_md, audience_type, is_pinned, pinned_at, status, published_at)
values (current_setting('test.a_all')::uuid, '00000000-0000-0000-0000-000000000001', 'Pin 4', 'Body 4', 'all', true, now(), 'published', now());

select is(
  (select is_pinned from public.announcements where id = current_setting('test.a_pin1')::uuid),
  false,
  'oldest pinned announcement is automatically unpinned when 4th is pinned'
);

select is(
  (select count(*)::int from public.announcements where estate_id = '00000000-0000-0000-0000-000000000001' and is_pinned = true and status = 'published'),
  3,
  'at most 3 published announcements remain pinned'
);

-- 7. RT03 resident sees estate-wide announcement and marks read
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select public.mark_announcement_read(current_setting('test.a_all')::uuid);
select is(
  (select count(*)::int from public.announcement_reads where announcement_id = current_setting('test.a_all')::uuid),
  1,
  'resident reads estate-wide announcement'
);

-- 8. Read stats RPC aggregates read_users and read_units
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select is(
  (public.get_announcement_read_stats(current_setting('test.a_all')::uuid) ->> 'read_users')::int,
  1,
  'get_announcement_read_stats returns accurate read count'
);

select tests.clear_auth();
select * from finish();
rollback;
