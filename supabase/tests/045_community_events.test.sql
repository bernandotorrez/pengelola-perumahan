begin;
set search_path = public, extensions;
select plan(12);

insert into public.estates (id, name, slug, short_code) values
  ('32500000-0000-4000-8000-000000000001', 'Estate Kegiatan', 'event-fixture', 'EVT'),
  ('32500000-0000-4000-8000-000000000002', 'Estate Lain', 'event-other', 'OTHER');
insert into public.rts (id, estate_id, number)
values ('32500000-0000-4000-8000-000000000003', '32500000-0000-4000-8000-000000000001', 1);
select set_config('test.event_secretary', tests.create_user(
  'event-secretary@kir2.test', '32500000-0000-4000-8000-000000000001', '{sekretaris}'
)::text, true);
select set_config('test.event_resident1', tests.create_user(
  'event-resident1@kir2.test', '32500000-0000-4000-8000-000000000001', '{security}'
)::text, true);
select set_config('test.event_resident2', tests.create_user(
  'event-resident2@kir2.test', '32500000-0000-4000-8000-000000000001', '{security}'
)::text, true);

select ok(not has_table_privilege('anon', 'public.events', 'select'), 'anon cannot view events');
select tests.authenticate_as(current_setting('test.event_secretary')::uuid, 'aal1');
select throws_ok(
  $$insert into public.events (estate_id, kind, category, title, start_at, end_at)
    values ('32500000-0000-4000-8000-000000000001', 'community_activity', 'sports', 'Senam', now()+interval '1 day', now()+interval '2 days')$$,
  '42501', null, 'creation requires MFA'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.event_secretary')::uuid, 'aal2');
select lives_ok($$insert into public.events (id, estate_id, kind, category, title, start_at, end_at, capacity, rsvp_enabled)
  values ('32500000-0000-4000-8000-000000000004', '32500000-0000-4000-8000-000000000001', 'community_activity',
    'sports', 'Senam', now()+interval '1 day', now()+interval '2 days', 1, true)$$, 'secretary creates an activity');
select lives_ok($$insert into public.events (estate_id, kind, category, title, start_at, end_at, audience_type, audience_rt_ids)
  values ('32500000-0000-4000-8000-000000000001', 'community_activity', 'sports', 'Senam tertutup', now()+interval '1 day',
  now()+interval '2 days', 'rts', '{32500000-0000-4000-8000-000000000003}')$$, 'secretary can target one RT');
select lives_ok($$insert into public.event_series (estate_id, kind, category, title, start_time, duration_minutes, frequency, day_of_month, starts_on)
  values ('32500000-0000-4000-8000-000000000001', 'community_activity', 'sports', 'Seri senam', '06:00', 60, 'monthly_by_date', 1,
  (now() at time zone 'Asia/Jakarta')::date)$$, 'active series generates instances at creation');
select ok((select count(*) between 2 and 4 from public.events where title = 'Seri senam'), 'monthly occurrences stay within the 90-day horizon');
select is((select public.generate_series_events((select id from public.event_series where title = 'Seri senam'))), 0, 'recurrence refresh is idempotent');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.event_resident1')::uuid, 'aal1');
select is((select count(*)::integer from public.events where title = 'Senam tertutup'), 0, 'unrelated user cannot read targeted activity');
select lives_ok($$select public.rsvp_event('32500000-0000-4000-8000-000000000004', 'yes')$$, 'first attendee can RSVP yes');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.event_resident2')::uuid, 'aal1');
select throws_ok($$select public.rsvp_event('32500000-0000-4000-8000-000000000004', 'yes')$$, 'P0001', 'event_full', 'capacity caps yes responses');
select lives_ok($$select public.rsvp_event('32500000-0000-4000-8000-000000000004', 'maybe')$$, 'maybe does not consume capacity');
select is((select rsvp::text from public.event_attendees), 'maybe', 'attendees see only their own response');
select tests.clear_auth();

select * from finish();
rollback;
