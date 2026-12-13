begin;
set search_path = public, extensions;
select plan(8);

do $$
declare v_estate uuid := '00000000-0000-0000-0000-000000000001';
begin
  insert into public.audit_logs (estate_id, action, table_name, created_at) values
    (v_estate, 'test.old', 'units', now() - interval '6 years'),
    (v_estate, 'test.recent', 'units', now() - interval '4 years');
  insert into public.data_export_logs (estate_id, actor_id, kind, row_count, created_at)
    select v_estate, id, 'finance_excel', 10, now() - interval '6 years' from auth.users limit 1;
  insert into public.data_export_logs (estate_id, actor_id, kind, row_count, created_at)
    select v_estate, id, 'finance_excel', 10, now() - interval '1 year' from auth.users limit 1;
end $$;

select is(
  (select count(*)::int from public.audit_logs where action in ('test.old', 'test.recent')), 2,
  'both audit rows exist before the purge'
);
select throws_ok(
  $$delete from public.audit_logs where action = 'test.old'$$, null, null,
  'direct DELETE on audit_logs is still refused'
);

select ok(private.purge_old_logs() >= 2, 'purge removes at least the two six-year-old rows');
select is(
  (select count(*)::int from public.audit_logs where action = 'test.old'), 0, 'old audit row is gone'
);
select is(
  (select count(*)::int from public.audit_logs where action = 'test.recent'), 1, 'recent audit row stays'
);
select is(
  (select count(*)::int from public.data_export_logs where created_at < now() - interval '5 years'), 0,
  'old export log rows are gone'
);
select throws_ok(
  $$delete from public.audit_logs where action = 'test.recent'$$, null, null,
  'the protection trigger is active again after the purge'
);
select is(
  (select status from public.job_runs where job_name = 'log_retention' order by id desc limit 1), 'success',
  'the run is recorded in job_runs'
);

select * from finish();
rollback;
