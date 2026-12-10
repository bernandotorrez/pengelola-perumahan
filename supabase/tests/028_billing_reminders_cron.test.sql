begin;
set search_path = public, extensions;
select plan(6);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_period date := '2026-07-01'::date;
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';

  perform tests.authenticate_as('11111111-1111-1111-1111-111111111106'::uuid, 'aal2');
  perform public.generate_monthly_bills(v_estate, v_period);

  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  reset role;
end $$;

-- 1. H-3 reminder sent (2026-07-10 due_date -> ref date 2026-07-07)
select cmp_ok(
  private.run_billing_reminders('2026-07-07'::date),
  '>=',
  1,
  'H-3 reminder run notifies bill recipients'
);
select is(
  (
    select count(*)::int from public.notifications
    where user_id = current_setting('test.warga')::uuid
      and category = 'billing'
      and data ->> 'event' = 'bill.due_soon'
  ),
  1,
  'warga receives H-3 bill.due_soon notification'
);

-- 2. Re-running on H-3 is idempotent
select is(
  private.run_billing_reminders('2026-07-07'::date),
  0,
  're-running H-3 reminder on same date produces 0 duplicate notifications'
);

-- 3. H0 reminder sent (due_date 2026-07-10 -> ref date 2026-07-10)
select cmp_ok(
  private.run_billing_reminders('2026-07-10'::date),
  '>=',
  1,
  'H0 reminder run notifies due-today bills'
);

-- 4. Day 20 overdue reminder sent (ref date 2026-07-20)
select cmp_ok(
  private.run_billing_reminders('2026-07-20'::date),
  '>=',
  1,
  'Day 20 overdue reminder run notifies overdue units'
);

-- 5. job_runs recorded billing_reminders with status success
select is(
  (
    select count(*)::int from public.job_runs
    where job_name = 'billing_reminders'
      and status = 'success'
  ),
  4,
  'job_runs logs every billing_reminders execution'
);

select * from finish();
rollback;
