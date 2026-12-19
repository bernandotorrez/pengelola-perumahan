begin;
set search_path = public, extensions;
select plan(31);

-- Sports clubs (D67). Seed: sekretaris = ...107, bendahara = ...106, warga C-12 (verified household) = ...111,
-- an unverified applicant = ...112.
\set estate '00000000-0000-0000-0000-000000000001'
\set sekretaris '11111111-1111-1111-1111-111111111107'
\set bendahara '11111111-1111-1111-1111-111111111106'
\set warga '11111111-1111-1111-1111-111111111111'
\set pending '11111111-1111-1111-1111-111111111112'

-- 1-2. Who runs the clubs
select tests.authenticate_as(:'bendahara', 'aal2');
select throws_ok($t$ insert into public.clubs (estate_id, name, sport) values ('00000000-0000-0000-0000-000000000001', 'Klub Tidak Sah', 'Futsal') $t$,
  '42501', null, 'a treasurer cannot create a club');
select tests.authenticate_as(:'sekretaris', 'aal1');
select throws_ok($t$ insert into public.clubs (estate_id, name, sport) values ('00000000-0000-0000-0000-000000000001', 'Klub Tanpa MFA', 'Futsal') $t$,
  '42501', null, 'creating a club needs the second factor');

select tests.authenticate_as(:'sekretaris', 'aal2');
insert into public.clubs (estate_id, name, sport, description)
values (:'estate', 'Klub Bulu Tangkis KIR', 'Bulu tangkis', 'Main tiap Sabtu sore') returning id as club \gset
insert into public.clubs (estate_id, name, sport) values (:'estate', 'Klub Senam Lansia', 'Senam') returning id as club2 \gset
select set_config('test.club', :'club', true), set_config('test.club2', :'club2', true);
select is((select count(*)::int from public.clubs where estate_id = :'estate' and id in (:'club', :'club2')), 2, 'the secretary creates clubs');

-- 4-6. Joining
select tests.authenticate_as(:'pending', 'aal1');
select throws_ok($t$ select public.join_club(current_setting('test.club')::uuid) $t$, '42501', 'common.forbidden',
  'someone without a verified household cannot join');
select tests.authenticate_as(:'warga', 'aal1');
select throws_ok($t$ select public.join_club(gen_random_uuid()) $t$, 'P0001', 'common.not_found', 'an unknown club cannot be joined');
select lives_ok($t$ select public.join_club(current_setting('test.club')::uuid) $t$, 'a resident joins a club');
select lives_ok($t$ select public.join_club(current_setting('test.club')::uuid) $t$, 'joining twice is harmless');
select is((select member_count from public.list_clubs() where id = :'club'), 1, 'the club counts one member');
select is((select is_member from public.list_clubs() where id = :'club'), true, 'the resident sees they are a member');
select is((select is_member from public.list_clubs() where id = :'club2'), false, 'and not a member of the other club');

-- 10-13. A club's activity belongs to its members
select tests.authenticate_as(:'sekretaris', 'aal2');
insert into public.events (estate_id, kind, category, title, start_at, end_at, club_id)
values (:'estate', 'community_activity', 'sports', 'Latihan bulu tangkis', now() + interval '3 days', now() + interval '3 days 2 hours', :'club')
returning id as ev \gset
select set_config('test.ev', :'ev', true);
select throws_ok($t$ insert into public.events (estate_id, kind, category, title, start_at, end_at, club_id, audience_type, audience_rt_ids)
  values ('00000000-0000-0000-0000-000000000001', 'community_activity', 'sports', 'Salah RT', now() + interval '3 days', now() + interval '3 days 1 hour',
  current_setting('test.club')::uuid, 'rts', array[(select id from public.rts where estate_id = '00000000-0000-0000-0000-000000000001' limit 1)]) $t$,
  '23514', 'invalid_event_audience', 'a club activity cannot be narrowed to RTs');
select is((select count(*)::int from public.events where id = :'ev'), 1, 'the secretary sees the club activity');
select tests.authenticate_as(:'warga', 'aal1');
select is((select count(*)::int from public.events where id = :'ev'), 1, 'a member sees the club activity in the calendar');
select tests.authenticate_as(:'bendahara', 'aal2');
select is((select count(*)::int from public.events where id = :'ev'), 0, 'a resident who is not a member does not');
select throws_ok($t$ select public.rsvp_event(current_setting('test.ev')::uuid, 'yes') $t$, '42501', 'rsvp_unavailable',
  'and cannot RSVP to it');
select is(public.get_event_rsvp_count(:'ev'), 0, 'nor learn its RSVP count');

-- 15. The club cannot be moved afterwards
select tests.authenticate_as(:'sekretaris', 'aal2');
select throws_ok($t$ update public.events set club_id = current_setting('test.club2')::uuid where id = current_setting('test.ev')::uuid $t$,
  '42501', null, 'the club of an activity is not editable');

-- 16. Push to the members only
select tests.clear_auth();
select is((select count(*)::int from public.notifications where user_id = :'warga' and data->>'event_id' = :'ev'
  and title = 'Kegiatan klub Klub Bulu Tangkis KIR' and push_requested), 1, 'the member gets one push for the new activity');
select is((select count(*)::int from public.notifications where user_id <> :'warga' and data->>'event_id' = :'ev'), 0,
  'nobody else is notified');

-- 18. A series of club activities keeps its club and notifies once
select tests.authenticate_as(:'sekretaris', 'aal2');
insert into public.event_series (estate_id, kind, category, title, start_time, duration_minutes, frequency, by_weekday, starts_on, club_id)
values (:'estate', 'community_activity', 'sports', 'Senam pagi klub', '06:00', 60, 'weekly', array[1], (now() at time zone 'Asia/Jakarta')::date, :'club2')
returning id as ser \gset
select tests.clear_auth();
select ok((select count(*) > 1 and bool_and(club_id = :'club2'::uuid) from public.events where series_id = :'ser'),
  'generated occurrences carry the club of their series');
select is((select count(*)::int from public.notifications where user_id = :'warga' and title like 'Kegiatan klub Klub Senam%'), 0,
  'a resident who has not joined the senam club hears nothing about its series');

-- 19-20. Reminders reach members, once, unless they said no
select tests.authenticate_as(:'sekretaris', 'aal2');
insert into public.events (estate_id, kind, category, title, start_at, end_at, club_id, rsvp_enabled)
values (:'estate', 'community_activity', 'sports', 'Sparing besok', now() + interval '23 hours 50 minutes', now() + interval '25 hours', :'club', true)
returning id as soon \gset
insert into public.events (estate_id, kind, category, title, start_at, end_at, club_id, rsvp_enabled)
values (:'estate', 'community_activity', 'sports', 'Sparing tidak ikut', now() + interval '23 hours 50 minutes', now() + interval '25 hours', :'club', true)
returning id as declined \gset
select set_config('test.declined', :'declined', true);
select tests.authenticate_as(:'warga', 'aal1');
select lives_ok($t$ select public.rsvp_event(current_setting('test.declined')::uuid, 'no') $t$, 'a member can say they will not come');
select tests.clear_auth();
select private.club_event_reminders();
select private.club_event_reminders();
select is((select count(*)::int from public.notifications where user_id = :'warga' and data->>'event_id' = :'soon'
  and title = 'Pengingat kegiatan klub besok'), 1, 'a member without any RSVP gets one reminder, however often the job runs');
select is((select count(*)::int from public.notifications where user_id = :'warga' and data->>'event_id' = :'declined'
  and title = 'Pengingat kegiatan klub besok'), 0, 'someone who said no is not reminded');

-- 21. Cancelling tells the members
select tests.authenticate_as(:'sekretaris', 'aal2');
update public.events set status = 'cancelled', cancel_reason = 'Hujan deras' where id = :'ev';
select tests.clear_auth();
select is((select count(*)::int from public.notifications where user_id = :'warga' and data->>'event_id' = :'ev'
  and title = 'Kegiatan klub Klub Bulu Tangkis KIR dibatalkan'), 1, 'the member is told the activity was cancelled');

-- 22-23. An inactive club takes no new activity
select tests.authenticate_as(:'sekretaris', 'aal2');
update public.clubs set is_active = false where id = :'club2';
select throws_ok($t$ insert into public.events (estate_id, kind, category, title, start_at, end_at, club_id)
  values ('00000000-0000-0000-0000-000000000001', 'community_activity', 'sports', 'Klub libur', now() + interval '5 days', now() + interval '5 days 1 hour',
  current_setting('test.club2')::uuid) $t$, '23514', 'club_unavailable', 'an inactive club cannot get a new activity');
select tests.authenticate_as(:'warga', 'aal1');
select is((select count(*)::int from public.list_clubs() where id = :'club2'), 0, 'residents no longer see an inactive club');

-- 24-25. Members: the board reads and removes, a resident leaves
select tests.authenticate_as(:'sekretaris', 'aal2');
select is((select count(*)::int from public.list_club_members(:'club')), 1, 'the board lists the members of a club');
select tests.authenticate_as(:'warga', 'aal1');
select throws_ok($t$ select * from public.list_club_members(current_setting('test.club')::uuid) $t$, '42501', 'common.forbidden',
  'a resident cannot list the members');
select lives_ok($t$ select public.leave_club(current_setting('test.club')::uuid) $t$, 'a member leaves the club');
select is((select count(*)::int from public.events where club_id = :'club'), 0, 'and no longer sees its activities');

select * from finish();
rollback;
