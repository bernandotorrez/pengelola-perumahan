begin;
set search_path = public, extensions;
select plan(14);
select set_config('reports.test_unit', (
  select id::text from public.units where label = 'C-12' and estate_id = '00000000-0000-0000-0000-000000000001'
), true);
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select lives_ok($$select public.create_report('b3011111-aaaa-4111-8111-000000000001',
  current_setting('reports.test_unit')::uuid, 'street_light', 'Lampu jalan padam', 'Dekat belokan', null,
  'public', '{}')$$, 'A verified resident can publish a report');
select lives_ok($$select public.create_report('b3011111-aaaa-4111-8111-000000000002',
  current_setting('reports.test_unit')::uuid, 'noise', 'Suara keras malam hari', 'Laporan sintetis', null,
  'public', '{}')$$, 'A sensitive category is automatically kept private');
select is((select visibility::text from public.list_reports('mine') where id = 'b3011111-aaaa-4111-8111-000000000002'),
  'private', 'A public flag cannot expose a noise report');
select throws_ok($$select public.create_report('b3011111-aaaa-4111-8111-000000000003',
  'b3011111-aaaa-4111-8111-000000000003', 'other', 'Lokasi lain', 'Laporan sintetis', null, 'private', '{}')$$,
  '42501', 'common.forbidden', 'A resident cannot choose another home');
select throws_ok($$select public.create_report('b3011111-aaaa-4111-8111-000000000003',
  current_setting('reports.test_unit')::uuid, 'other', 'Foto orang lain', 'Laporan sintetis', null, 'private',
  array['other/file.jpg'])$$, 'P0001', 'reports.invalid_photo', 'Only verified uploads for this report may be attached');
select lives_ok($$select public.add_report_comment('b3011111-aaaa-4111-8111-000000000001', 'Mohon diperiksa')$$,
  'The resident can comment on their report');
select is((select count(*) from public.report_events where report_id = 'b3011111-aaaa-4111-8111-000000000001'),
  1::bigint, 'Submission creates a timeline event');
select tests.clear_auth();
select is((select count(*) from public.notifications where category = 'report'
  and data->>'report_id' = 'b3011111-aaaa-4111-8111-000000000001'), 1::bigint, 'The correct RT receives the in-app notification');

select tests.authenticate_as('11111111-1111-1111-1111-111111111112');
select is((select count(*) from public.list_reports('nearby') where id = 'b3011111-aaaa-4111-8111-000000000001'),
  1::bigint, 'A same-estate account sees the public report');
select is((select count(*) from public.list_reports('detail', 'b3011111-aaaa-4111-8111-000000000002')),
  0::bigint, 'A same-estate account cannot see a private report');
select ok((select reporter_name is null and rt_id is null and unit_label is null
  from public.list_reports('detail', 'b3011111-aaaa-4111-8111-000000000001')), 'Public reports conceal the resident identity and address');
select throws_ok($$select reporter_id from public.reports$$, '42501', null,
  'Direct queries do not reveal the resident ID');
select throws_ok($$select public.add_report_comment('b3011111-aaaa-4111-8111-000000000001', 'Bukan pelapor')$$,
  '42501', 'common.forbidden', 'Public report visibility does not convey comment permission');
select tests.clear_auth();
set local role anon;
select throws_ok($$select public.list_reports('nearby')$$, '42501', null, 'Unauthenticated visitors cannot read reports');
reset role;
select * from finish();
rollback;
