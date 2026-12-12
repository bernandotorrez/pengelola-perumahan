begin;
set search_path = public, extensions;
select plan(16);
select set_config('reports.test_unit', (
  select id::text from public.units where label = 'C-12' and estate_id = '00000000-0000-0000-0000-000000000001'
), true);
select set_config('reports.test_rt', (select rt_id::text from public.units where id = current_setting('reports.test_unit')::uuid), true);
select set_config('reports.rt_head', (select user_id::text from public.user_roles
  where estate_id = '00000000-0000-0000-0000-000000000001' and role = 'ketua_rt'
    and rt_id = current_setting('reports.test_rt')::uuid and revoked_at is null limit 1), true);
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select public.create_report('b3012222-aaaa-4111-8111-000000000001',
  current_setting('reports.test_unit')::uuid, 'cleanliness', 'Sampah dekat pos',
  'Laporan sintetis', null, 'public', '{}');
select throws_ok($$ select public.rate_report('b3012222-aaaa-4111-8111-000000000001', 5, 'Belum selesai') $$,
  'P0001', 'reports.rating_unavailable', 'The reporter cannot rate an unfinished report');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111103','aal2');
select is((select count(*) from public.list_reports('staff') where id = 'b3012222-aaaa-4111-8111-000000000001'),
  0::bigint, 'An RT head cannot see this report in their queue from another RT');
select throws_ok($$ select public.update_report_status('b3012222-aaaa-4111-8111-000000000001', 'in_progress', null) $$,
  '42501', 'common.forbidden', 'An RT head outside the report scope cannot act on it');
select tests.clear_auth();
select tests.authenticate_as(current_setting('reports.rt_head')::uuid);
select throws_ok($$ select public.update_report_status('b3012222-aaaa-4111-8111-000000000001', 'in_progress', null) $$,
  '42501', 'common.forbidden', 'Management requires MFA');
select tests.clear_auth();
select tests.authenticate_as(current_setting('reports.rt_head')::uuid, 'aal2');
select is((select count(*) from public.list_reports('staff', p_rt_id => current_setting('reports.test_rt')::uuid,
  p_status => 'new', p_category => 'cleanliness') where id = 'b3012222-aaaa-4111-8111-000000000001'),
  1::bigint, 'The matching report can be found by RT, category, and status');
select throws_ok($$ select public.update_report_status('b3012222-aaaa-4111-8111-000000000001', 'rejected', null) $$,
  'P0001', 'reports.note_required', 'Rejection needs a reason');
select throws_ok($$ select public.assign_report('b3012222-aaaa-4111-8111-000000000001', '11111111-1111-1111-1111-111111111112') $$,
  'P0001', 'reports.invalid_assignee', 'A resident without a handling role cannot be assigned');
select lives_ok($$ select public.assign_report('b3012222-aaaa-4111-8111-000000000001', current_setting('reports.rt_head')::uuid) $$,
  'The in-scope RT head can be assigned');
select lives_ok($$ select public.add_report_comment('b3012222-aaaa-4111-8111-000000000001', 'Catatan pengurus', true) $$,
  'The RT head can add an internal comment');
select is((select count(*) from public.report_comments where report_id = 'b3012222-aaaa-4111-8111-000000000001'
  and is_internal), 1::bigint, 'The in-scope RT head can read the internal comment');
select lives_ok($$ select public.update_report_status('b3012222-aaaa-4111-8111-000000000001', 'in_progress', 'Sedang diperiksa') $$,
  'A new report can move to in progress');
select lives_ok($$ select public.update_report_status('b3012222-aaaa-4111-8111-000000000001', 'resolved', 'Sampah dibersihkan') $$,
  'An in-progress report can be resolved');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select is((select count(*) from public.report_comments where report_id = 'b3012222-aaaa-4111-8111-000000000001' and is_internal),
  0::bigint, 'The reporter cannot read internal comments');
select lives_ok($$ select public.rate_report('b3012222-aaaa-4111-8111-000000000001', 5, 'Terima kasih') $$,
  'The reporter can rate the resolved report');
select tests.clear_auth();
select is((select rating::integer from public.reports where id = 'b3012222-aaaa-4111-8111-000000000001'),
  5, 'The submitted rating is stored');
select is((select count(*) from public.notifications where category = 'report' and user_id = '11111111-1111-1111-1111-111111111111'
  and data->>'report_id' = 'b3012222-aaaa-4111-8111-000000000001'), 2::bigint, 'Both status changes notify the reporter');
select * from finish();
rollback;
