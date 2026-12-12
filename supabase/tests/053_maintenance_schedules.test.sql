begin;
set search_path = public, extensions;
select plan(22);

insert into public.facilities (id, estate_id, name, type)
values ('a5300000-0000-4000-8000-000000000a11', '00000000-0000-0000-0000-000000000001', 'Lampu Jalan Blok C', 'street_light');
insert into public.facilities (id, estate_id, name, type, is_active)
values ('a5300000-0000-4000-8000-000000000a12', '00000000-0000-0000-0000-000000000001', 'Taman Lama', 'park', false);
insert into public.vendors (id, estate_id, name, category)
values ('a5300000-0000-4000-8000-000000000a21', '00000000-0000-0000-0000-000000000001', 'CV Listrik Aman', 'electrical');

select is(private.advance_due_date('2026-01-31', 'monthly', '2026-02-15'), '2026-02-28'::date, 'month end clamps to the last day');
select is(private.advance_due_date('2026-01-31', 'monthly', '2026-03-01'), '2026-03-31'::date, 'month end does not drift after a clamp');
select is(private.advance_due_date('2026-01-10', 'weekly', '2026-01-25'), '2026-01-31'::date, 'weekly skips elapsed intervals');
select is(private.advance_due_date('2026-01-10', 'semiannual', '2026-01-10'), '2026-07-10'::date, 'semiannual adds six months');
select is((select count(*) from cron.job where jobname = 'maintenance_schedule_tickets'), 1::bigint, 'the cron job is scheduled');

select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select is((select count(*) from public.maintenance_schedules), 0::bigint, 'residents cannot read schedules');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select throws_ok($$insert into public.maintenance_schedules(estate_id, facility_id, title, interval, next_due_date)
  values ('00000000-0000-0000-0000-000000000001', 'a5300000-0000-4000-8000-000000000a11', 'Cek lampu', 'monthly', current_date)$$,
  '42501', null, 'security cannot create schedules');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select lives_ok($$insert into public.maintenance_schedules(id, estate_id, facility_id, title, interval, next_due_date, vendor_id, assignee_id)
  values ('a5300000-0000-4000-8000-000000000b01', '00000000-0000-0000-0000-000000000001', 'a5300000-0000-4000-8000-000000000a11',
  'Cek lampu jalan', 'weekly', current_date + 10, 'a5300000-0000-4000-8000-000000000a21', '11111111-1111-1111-1111-111111111108')$$,
  'the secretary creates a weekly schedule');
select throws_ok($$insert into public.maintenance_schedules(estate_id, facility_id, title, interval, next_due_date, assignee_id)
  values ('00000000-0000-0000-0000-000000000001', 'a5300000-0000-4000-8000-000000000a11', 'Salah orang', 'monthly', current_date,
  '11111111-1111-1111-1111-111111111111')$$, 'P0001', 'common.invalid_input', 'a resident cannot be a schedule assignee');
select throws_ok($$insert into public.maintenance_schedules(estate_id, facility_id, title, interval, next_due_date)
  values ('00000000-0000-0000-0000-000000000001', 'a5300000-0000-4000-8000-000000000a12', 'Taman lama', 'monthly', current_date)$$,
  'P0001', 'common.invalid_input', 'an inactive facility cannot be scheduled');
select lives_ok($$insert into public.maintenance_schedules(id, estate_id, facility_id, title, interval, next_due_date, lead_days)
  values ('a5300000-0000-4000-8000-000000000b02', '00000000-0000-0000-0000-000000000001', 'a5300000-0000-4000-8000-000000000a11',
  'Cek jauh', 'yearly', current_date + 200, 30)$$, 'a far schedule is accepted');
select tests.clear_auth();

-- Before the lead window nothing is created.
select is(private.run_maintenance_schedule_tickets(current_date), 0, 'no ticket is created outside the lead window');
select is(private.run_maintenance_schedule_tickets(current_date + 3), 1, 'a ticket is created 7 days before the due date');
select is(private.run_maintenance_schedule_tickets(current_date + 4), 0, 'a second run does not duplicate the open ticket');
select is((select count(*) from public.maintenance_tickets where schedule_id = 'a5300000-0000-4000-8000-000000000b01'), 1::bigint,
  'exactly one ticket exists for the schedule');
select is((select vendor_id::text || ':' || assignee_id::text from public.maintenance_tickets
  where schedule_id = 'a5300000-0000-4000-8000-000000000b01'),
  'a5300000-0000-4000-8000-000000000a21:11111111-1111-1111-1111-111111111108', 'the ticket inherits vendor and assignee');
select is((select count(*) from public.notifications where user_id = '11111111-1111-1111-1111-111111111107'
  and data->>'schedule_id' = 'a5300000-0000-4000-8000-000000000b01'), 1::bigint, 'the secretary is notified of the routine ticket');
select is((select status from public.job_runs where job_name = 'maintenance_schedule_tickets' order by id desc limit 1), 'success',
  'the run is recorded in job_runs');

-- Finishing the ticket moves the schedule forward.
select set_config('test.s_ticket', (select id::text from public.maintenance_tickets
  where schedule_id = 'a5300000-0000-4000-8000-000000000b01'), true);
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select public.update_ticket_status(current_setting('test.s_ticket')::uuid, 'in_progress', null);
select public.update_ticket_status(current_setting('test.s_ticket')::uuid, 'done', 'Semua lampu menyala');
select tests.clear_auth();
select is((select next_due_date from public.maintenance_schedules where id = 'a5300000-0000-4000-8000-000000000b01'),
  current_date + 17, 'the next due date advances by one interval after completion');
select is(private.run_maintenance_schedule_tickets(current_date + 4), 0, 'the advanced schedule is outside the window again');
select is(private.run_maintenance_schedule_tickets(current_date + 10), 1, 'the next cycle creates a new ticket');

-- Cancelling also moves the schedule so it is not recreated every day.
select set_config('test.s_ticket2', (select id::text from public.maintenance_tickets
  where schedule_id = 'a5300000-0000-4000-8000-000000000b01' and status = 'open'), true);
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select public.update_ticket_status(current_setting('test.s_ticket2')::uuid, 'cancelled', 'Ditunda');
select tests.clear_auth();
select is((select next_due_date from public.maintenance_schedules where id = 'a5300000-0000-4000-8000-000000000b01'),
  current_date + 24, 'cancelling advances the schedule too');

select * from finish();
rollback;
