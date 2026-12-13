begin;
set search_path = public, extensions;
select plan(11);

insert into public.estates (id, name, slug, short_code) values
  ('82000000-0000-4000-8000-000000000001', 'Estate Job A', 'job-82-a', 'JOBA82'),
  ('82000000-0000-4000-8000-000000000002', 'Estate Job B', 'job-82-b', 'JOBB82');
select set_config('test.admin_a', tests.create_user('admin82a@kir2.test', '82000000-0000-4000-8000-000000000001',
  array['super_admin']::public.app_role[])::text, true);
select set_config('test.admin_b', tests.create_user('admin82b@kir2.test', '82000000-0000-4000-8000-000000000002',
  array['super_admin']::public.app_role[])::text, true);
select set_config('test.member_a', tests.create_user('member82a@kir2.test', '82000000-0000-4000-8000-000000000001')::text, true);

insert into public.job_runs (job_name, estate_id, status, error, finished_at) values
  ('job82', '82000000-0000-4000-8000-000000000001', 'failed', 'boom A', now()),
  ('job82', '82000000-0000-4000-8000-000000000002', 'failed', 'boom B', now()),
  ('job82', null, 'success', null, now());

select tests.authenticate_as(current_setting('test.admin_a')::uuid, 'aal2');
select is((select array_agg(error order by error) from public.job_runs where job_name = 'job82'), array['boom A'],
  'an estate admin sees only the failures of their own estate (no other estate, no global rows)');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.admin_b')::uuid, 'aal2');
select is((select array_agg(error order by error) from public.job_runs where job_name = 'job82'), array['boom B'],
  'and the other estate admin sees only theirs');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.member_a')::uuid, 'aal2');
select is((select count(*)::int from public.job_runs where job_name = 'job82'), 0, 'a non-admin sees no job rows');
select tests.clear_auth();

select ok(exists (select 1 from pg_indexes where indexname = 'job_runs_estate_time_idx'), 'per-estate index on job_runs exists');

-- Retention -------------------------------------------------------------------------------------------------------------------------------
insert into public.job_runs (job_name, status, started_at, finished_at) values
  ('old82', 'success', now() - interval '91 days', now() - interval '91 days'),
  ('new82', 'success', now() - interval '89 days', now() - interval '89 days');
select ok(private.purge_old_job_runs(now()) >= 1, 'purge_old_job_runs deletes rows');
select is((select count(*)::int from public.job_runs where job_name = 'old82'), 0, 'rows older than 90 days are gone');
select is((select count(*)::int from public.job_runs where job_name = 'new82'), 1, 'recent rows stay');
select is((select count(*)::int from public.job_runs where job_name = 'job82'), 3, 'failure rows of today stay');
select ok(not has_function_privilege('authenticated', 'private.purge_old_job_runs(timestamptz)', 'execute'),
  'the purge is not callable by API roles');

-- Tenant-table indexes (docs/runbooks/uji-beban.md)
select ok(exists (select 1 from pg_indexes where indexname = 'document_versions_estate_path_idx'
  and indexdef like '%(estate_id, file_path)%'), 'document_versions is indexed for the storage in-use lookup');
select ok(exists (select 1 from pg_indexes where indexname = 'shift_swaps_estate_created_idx'
  and indexdef like '%(estate_id, created_at DESC)%'), 'shift_swap_requests is indexed for the estate-wide list');

select * from finish();
rollback;
