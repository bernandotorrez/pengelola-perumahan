begin;
set search_path = public, extensions;
select plan(43);

-- super_admin ...101, ketua_rw ...102, bendahara ...106; estate kir2 (60 billable houses, IPL rate from 2026-01-01).
insert into public.estates (id, name, slug, short_code)
values ('100a0000-0000-4000-8000-000000000001', 'Estate 100', 'estate-100', 'E100');
insert into public.estate_settings (estate_id) values ('100a0000-0000-4000-8000-000000000001')
on conflict (estate_id) do nothing;

do $$
begin
  perform set_config('test.estate', '00000000-0000-0000-0000-000000000001', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
end $$;

-- Defaults keep today's behaviour
select is(
  (select ipl_issue_day::int from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  1,
  'houses that exist today keep issuing on the 1st'
);
select is(
  (select ipl_auto_issue from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  true,
  'automatic issuing is on by default'
);

-- Saving the schedule
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.update_finance_settings('{"ipl_issue_day": 25, "ipl_due_day": 28}'::jsonb);
select is(
  (select ipl_issue_day::int || '/' || ipl_due_day::int from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  '25/28',
  'the issue day and the due day are saved'
);
select public.update_finance_settings('{"unique_code_enabled": true}'::jsonb);
select is(
  (select ipl_issue_day::int || '/' || ipl_due_day::int || '/' || ipl_auto_issue::text from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  '25/28/true',
  'a patch without the schedule keys leaves the schedule alone'
);

select throws_ok($$ select public.update_finance_settings('{"ipl_issue_day": 0}'::jsonb) $$, 'P0001', 'common.invalid_input', 'day 0 is rejected');
select throws_ok($$ select public.update_finance_settings('{"ipl_issue_day": 29}'::jsonb) $$, 'P0001', 'common.invalid_input', 'day 29 is rejected');

-- A bill may not be issued after it is due
select throws_ok(
  $$ select public.update_finance_settings('{"ipl_issue_day": 30, "ipl_due_day": 28}'::jsonb) $$,
  'P0001', 'common.invalid_input', 'a day beyond 28 is invalid input, not the due-day rule'
);
select throws_ok($$ select public.update_finance_settings('{"ipl_issue_day": 25.5}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a fractional day is invalid input');
select throws_ok($$ select public.update_finance_settings('{"ipl_issue_day": "abc"}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a non-numeric day is invalid input');
select throws_ok($$ select public.update_finance_settings('{"ipl_issue_day": 99999}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a huge day is invalid input, not a numeric overflow');
select throws_ok($$ select public.update_finance_settings('{"ipl_auto_issue": "yes"}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a string is not a boolean');
select throws_ok($$ select public.update_finance_settings('{"ipl_auto_issue": 2}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a number is not a boolean');
-- The issue day may come after the due day: bills are then issued for the next month (open on the 26th, due on the 1st)
select lives_ok(
  $$ select public.update_finance_settings('{"ipl_issue_day": 26, "ipl_due_day": 1}'::jsonb) $$,
  'an issue day after the due day is accepted'
);
select is(
  (select ipl_issue_day::int || '/' || ipl_due_day::int || '/' || ipl_auto_issue::text from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  '26/1/true',
  'and saved as given'
);
select lives_ok(
  $$ select public.update_finance_settings('{"ipl_due_day": 5}'::jsonb) $$,
  'lowering the due day below the issue day is accepted'
);
select lives_ok(
  $$ select public.update_finance_settings('{"ipl_issue_day": 20, "ipl_auto_issue": false}'::jsonb) $$,
  'automatic issuing can be switched off and on again with any days'
);
select lives_ok(
  $$ select public.update_finance_settings('{"ipl_auto_issue": true}'::jsonb) $$,
  'turning it back on needs no re-check of the days'
);
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(
  $$ select public.update_finance_settings('{"ipl_issue_day": 5}'::jsonb) $$,
  '42501', 'finance.insufficient_permission', 'ketua_rw cannot change the schedule'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok(
  $$ select public.update_finance_settings('{"ipl_issue_day": 5}'::jsonb) $$,
  '42501', 'auth.mfa_required', 'MFA is required to change the schedule'
);
select tests.clear_auth();
select is(
  (select ipl_issue_day::int from public.estate_settings where estate_id = '100a0000-0000-4000-8000-000000000001'),
  1,
  'another estate keeps its own schedule'
);

-- The daily check
update public.estate_settings set ipl_issue_day = 25, ipl_due_day = 28, ipl_auto_issue = true
where estate_id = current_setting('test.estate')::uuid;
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-03-24'),
  0,
  'nothing is issued before the issue day'
);
select is(
  (select count(*)::int from public.bills where period = '2031-03-01'),
  0,
  'and no bill exists for that month yet'
);
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-03-25'),
  60,
  'on the issue day the bills of that month are issued'
);
select is(
  (select count(*)::int from public.bills where period = '2031-03-01' and estate_id = current_setting('test.estate')::uuid),
  60,
  'one bill per billable house, for the month of the issue day'
);
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-03-25'),
  0,
  'running it twice on the same day does not issue twice'
);
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-03-26'),
  0,
  'the day after the issue day issues nothing more'
);
update public.estate_settings set ipl_auto_issue = false where estate_id = current_setting('test.estate')::uuid;
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-04-25'),
  0,
  'with automatic issuing off nothing is issued even on the issue day'
);
update public.estate_settings set ipl_auto_issue = true, ipl_issue_day = 1 where estate_id = current_setting('test.estate')::uuid;
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-05-01'),
  60,
  'the default day 1 behaves as before'
);

-- Issue day after the due day: the bills are for next month and fall due on its due day
update public.estate_settings set ipl_issue_day = 26, ipl_due_day = 1, ipl_auto_issue = true
where estate_id = current_setting('test.estate')::uuid;
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-07-25'),
  0,
  'before the 26th nothing is issued'
);
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-07-26'),
  60,
  'on the 26th the bills of the NEXT month are issued'
);
select is(
  (select count(*)::int from public.bills where period = '2031-08-01' and due_date = '2031-08-01'
     and estate_id = current_setting('test.estate')::uuid),
  60,
  'they are for August and fall due on August 1st'
);
select is(
  (select count(*)::int from public.bills where period = '2031-07-01' and estate_id = current_setting('test.estate')::uuid),
  0,
  'and nothing was issued for July'
);
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-07-26'),
  0,
  'a second run on the 26th issues nothing more'
);
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-12-26'),
  60,
  'in December it reaches over the year end into January'
);
select is(
  (select count(*)::int from public.bills where period = '2032-01-01' and estate_id = current_setting('test.estate')::uuid),
  60,
  'the bills are for January of the next year'
);
-- Same day as the due day, or before it: the month of the issue day
update public.estate_settings set ipl_issue_day = 10, ipl_due_day = 10 where estate_id = current_setting('test.estate')::uuid;
select is(
  private.run_auto_issue_for_estate(current_setting('test.estate')::uuid, '2031-09-10'),
  60,
  'issue day equal to the due day issues the same month'
);
select is(
  (select count(*)::int from public.bills where period = '2031-09-01' and estate_id = current_setting('test.estate')::uuid),
  60,
  'for September'
);
update public.estate_settings set ipl_issue_day = 1, ipl_due_day = 10, ipl_auto_issue = true where estate_id = current_setting('test.estate')::uuid;

-- An estate without a settings row keeps issuing on day 1, as before this change
delete from public.estate_settings where estate_id = '100a0000-0000-4000-8000-000000000001';
select is(
  private.run_auto_issue_for_estate('100a0000-0000-4000-8000-000000000001', '2031-06-02'),
  0,
  'without a settings row nothing is issued on another day'
);
select lives_ok(
  $$ select private.run_auto_issue_for_estate('100a0000-0000-4000-8000-000000000001', '2031-06-01') $$,
  'without a settings row day 1 still runs (and the estate has no houses, so nothing to issue)'
);

-- The daily cron job goes through the same check with each estate's own local date.
-- Pick a time zone whose local day is 1..28 so an issue day can match it (on the 29th-31st some zones qualify).
do $$
declare
  v_zone text;
  v_local date;
  v_before bigint;
  v_ret integer;
  v_expect integer := 0;
begin
  select coalesce(max(id), 0) into v_before from public.job_runs;
  perform set_config('test.cron_zone', '', true);
  foreach v_zone in array array['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Jakarta'] loop
    v_local := (now() at time zone v_zone)::date;
    if extract(day from v_local) <= 28 then
      update public.estates set timezone = v_zone where id = current_setting('test.estate')::uuid;
      update public.estate_settings set ipl_issue_day = extract(day from v_local)::smallint, ipl_due_day = 28, ipl_auto_issue = true
      where estate_id = current_setting('test.estate')::uuid;
      perform set_config('test.cron_zone', v_zone, true);
      perform set_config('test.cron_period', date_trunc('month', v_local)::date::text, true);
      v_expect := 60;
      exit;
    end if;
  end loop;
  if v_expect = 0 then
    -- no zone is on a day <= 28: the cron must then do nothing for an estate whose issue day is 28
    update public.estate_settings set ipl_issue_day = 28, ipl_due_day = 28, ipl_auto_issue = true
    where estate_id = current_setting('test.estate')::uuid;
    perform set_config('test.cron_period', date_trunc('month', now())::date::text, true);
  end if;
  v_ret := private.cron_generate_monthly_bills();
  perform set_config('test.expect_cron', v_expect::text, true);
  perform set_config('test.cron_ret', v_ret::text, true);
  perform set_config('test.job_before', v_before::text, true);
end $$;
select is(
  current_setting('test.cron_ret')::int,
  current_setting('test.expect_cron')::int,
  'the cron job returns the number of bills it issued: all of them on the estate''s issue day (by its own time zone), none otherwise'
);
select is(
  (select count(*)::int from public.bills where estate_id = current_setting('test.estate')::uuid and period = current_setting('test.cron_period')::date),
  current_setting('test.expect_cron')::int,
  'and exactly those bills exist for the month of the estate''s local date'
);
select is(
  (select status || '/' || rows_affected from public.job_runs
    where job_name = 'generate_monthly_bills' and id > current_setting('test.job_before')::bigint order by id desc limit 1),
  'success/' || current_setting('test.cron_ret'),
  'this run is recorded as a successful job with the rows it affected'
);
select ok(
  not has_function_privilege('authenticated', 'private.run_auto_issue_for_estate(uuid, date)', 'execute'),
  'signed-in users cannot trigger the daily check'
);

select * from finish();
rollback;
