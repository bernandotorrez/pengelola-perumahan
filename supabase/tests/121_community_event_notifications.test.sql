begin;
set search_path = public, extensions;
select plan(6);

\set estate '00000000-0000-0000-0000-000000000001'
\set resident '11111111-1111-1111-1111-111111111111'
select number, id from public.rts where estate_id = :'estate' and number = 1 \gset other_
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
insert into public.events (estate_id, kind, category, title, start_at, end_at)
values (:'estate', 'community_activity', 'sports', 'Senam terbuka', now()+interval '2 days', now()+interval '49 hours')
returning id as activity \gset
insert into public.events (estate_id, kind, category, title, start_at, end_at, audience_type, audience_rt_ids)
values (:'estate', 'community_activity', 'sports', 'Senam RT lain', now()+interval '2 days', now()+interval '49 hours',
  'rts', array[:'other_id'::uuid]) returning id as restricted \gset
update public.events set title = 'Senam pagi' where id = :'activity';
insert into public.event_series (
  estate_id, kind, category, title, start_time, duration_minutes, frequency, day_of_month, starts_on
) values (:'estate', 'community_activity', 'sports', 'Seri senam uji', '06:00', 60, 'monthly_by_date', 1,
  (now() at time zone 'Asia/Jakarta')::date) returning id as series \gset
select tests.clear_auth();

select is((select count(*) from public.notifications
  where estate_id = :'estate' and user_id = :'resident' and category = 'event'
    and data->>'event_id' = :'activity' and link = '/kegiatan/' || :'activity' and push_requested),
  1::bigint, 'a new activity queues one push before RSVP, even after an edit');
select is((select count(*) from public.notifications where user_id = :'resident' and data->>'event_id' = :'restricted'),
  0::bigint, 'a different RT is excluded');
select ok((select count(*) > 1 from public.events where estate_id = :'estate' and series_id = :'series'),
  'the series generated multiple occurrences');
select is((select count(*) from public.notifications n join public.events e
  on e.estate_id = n.estate_id and e.id::text = n.data->>'event_id'
  where e.estate_id = :'estate' and e.series_id = :'series' and n.user_id = :'resident' and n.push_requested),
  1::bigint, 'the series sends one notification');
insert into public.notification_preferences (user_id, category, push_enabled)
values (:'resident', 'event', false);
insert into public.events (estate_id, kind, category, title, start_at, end_at)
values (:'estate', 'community_activity', 'sports', 'Senam sore', now()+interval '2 days', now()+interval '49 hours')
returning id as muted \gset
select is((select push_requested from public.notifications where user_id = :'resident' and data->>'event_id' = :'muted'),
  false, 'muting push keeps the in-app notification');
select is((select count(*) from public.event_attendees where estate_id = :'estate' and event_id = :'activity'),
  0::bigint, 'the new notice does not register attendance');
select * from finish();
rollback;
