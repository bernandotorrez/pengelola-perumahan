begin;
set search_path = public, extensions;
select plan(31);

insert into public.estates (id, name, slug, short_code)
values ('32600000-0000-4000-8000-000000000001', 'Estate Rapat', 'meeting-fixture', 'MEET');
select set_config('test.meeting_secretary', tests.create_user(
  'meeting-secretary@kir2.test', '32600000-0000-4000-8000-000000000001', '{sekretaris}'
)::text, true);
select set_config('test.meeting_guest', tests.create_user(
  'meeting-guest@kir2.test', '32600000-0000-4000-8000-000000000001', '{security}'
)::text, true);
select set_config('test.meeting_outsider', tests.create_user(
  'meeting-outsider@kir2.test', '32600000-0000-4000-8000-000000000001', '{security}'
)::text, true);

insert into public.estates (id, name, slug, short_code)
values ('32600000-0000-4000-8000-000000000020', 'Estate Rapat Lain', 'meeting-other', 'MEEO');
insert into public.rts (id, estate_id, number) values ('32600000-0000-4000-8000-000000000021', '32600000-0000-4000-8000-000000000001', 1);
select set_config('test.meeting_rw', tests.create_user(
  'meeting-rw@kir2.test', '32600000-0000-4000-8000-000000000001', '{ketua_rw}')::text, true);
select set_config('test.meeting_rt', tests.create_user(
  'meeting-rt@kir2.test', '32600000-0000-4000-8000-000000000001', '{ketua_rt}', '32600000-0000-4000-8000-000000000021')::text, true);
select set_config('test.meeting_other_secretary', tests.create_user(
  'meeting-other-secretary@kir2.test', '32600000-0000-4000-8000-000000000020', '{sekretaris}')::text, true);

select ok(not has_table_privilege('anon', 'public.meeting_minutes', 'select'), 'anon cannot read minutes');
select tests.authenticate_as(current_setting('test.meeting_secretary')::uuid, 'aal2');
select lives_ok($$insert into public.events (id, estate_id, kind, category, title, agenda, start_at, end_at, rsvp_enabled)
  values ('32600000-0000-4000-8000-000000000002','32600000-0000-4000-8000-000000000001', 'board_meeting', 'meeting',
  'Rapat bulanan', '[{"title":"Anggaran"}]', now() + interval '23 hours 55 minutes', now() + interval '25 hours', true)$$, 'secretary can create a meeting');
select is(public.invite_to_meeting('32600000-0000-4000-8000-000000000002', array[current_setting('test.meeting_guest')::uuid]), 1, 'invite is created');
select is(public.invite_to_meeting('32600000-0000-4000-8000-000000000002', array[current_setting('test.meeting_guest')::uuid]), 0, 'invite retry is idempotent');
select throws_ok($$select public.invite_to_meeting('32600000-0000-4000-8000-000000000002', array['32600000-0000-4000-8000-0000000000ff'::uuid])$$,
  '23514', 'invalid_invitees', 'users without a role in the estate cannot be invited');
select lives_ok($$insert into public.meeting_attachments (estate_id, event_id, label, file_path)
  values ('32600000-0000-4000-8000-000000000001', '32600000-0000-4000-8000-000000000002', 'Draf anggaran.pdf',
    '32600000-0000-4000-8000-000000000001/32600000-0000-4000-8000-000000000002/32600000-0000-4000-8000-00000000000a.pdf')$$, 'secretary can attach a file to a scheduled meeting');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.meeting_rt')::uuid, 'aal2');
select throws_ok($$insert into public.events (estate_id, kind, category, title, start_at, end_at)
  values ('32600000-0000-4000-8000-000000000001', 'board_meeting', 'meeting', 'Rapat RT', now() + interval '2 days', now() + interval '2 days 1 hour')$$,
  '42501', null, 'a neighbourhood head cannot schedule a board meeting');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.meeting_other_secretary')::uuid, 'aal2');
select is((select count(*)::integer from public.events where kind = 'board_meeting'), 0, 'another estate cannot see the meeting');
select throws_ok($$select public.invite_to_meeting('32600000-0000-4000-8000-000000000002', array[current_setting('test.meeting_guest')::uuid])$$,
  '42501', 'meeting_unavailable', 'another estate cannot invite to the meeting');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.meeting_outsider')::uuid, 'aal1');
select is((select count(*)::integer from public.events where kind = 'board_meeting'), 0, 'other users cannot see meeting');
select is((select count(*)::integer from public.meeting_attachments), 0, 'other users cannot see meeting attachments');
select throws_ok($$select public.rsvp_event('32600000-0000-4000-8000-000000000002', 'yes')$$, '42501', 'rsvp_unavailable', 'only invitees can RSVP');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.meeting_guest')::uuid, 'aal1');
select is((select count(*)::integer from public.events where kind = 'board_meeting'), 1, 'invitee can see meeting');
select is((select count(*)::integer from public.meeting_attachments), 1, 'invitee can see meeting attachments');
select lives_ok($$select public.rsvp_event('32600000-0000-4000-8000-000000000002', 'maybe')$$, 'invitee can respond maybe');
select tests.clear_auth();
select is(private.event_reminders(), 1, 'day-before reminder includes invitee regardless of a maybe response');
select is(private.event_reminders(), 0, 're-running reminders does not enqueue duplicates');

update public.events set start_at = now() - interval '2 hours', end_at = now() - interval '1 hour'
where id = '32600000-0000-4000-8000-000000000002';
select tests.authenticate_as(current_setting('test.meeting_secretary')::uuid, 'aal2');
select lives_ok($$select public.save_meeting_minutes('32600000-0000-4000-8000-000000000002', 'Ringkasan', '[{"text":"Setuju"}]',
  array[current_setting('test.meeting_guest')::uuid])$$, 'secretary saves decisions and attendance');
select set_config('test.meeting_action', public.add_meeting_action_item(
  '32600000-0000-4000-8000-000000000002', 'Kirim rincian', current_setting('test.meeting_guest')::uuid, current_date
)::text, true);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.meeting_guest')::uuid, 'aal1');
select is((select count(*)::integer from public.meeting_minutes), 0, 'guest cannot access the minutes draft');
select is((select count(*)::integer from public.list_my_meeting_actions()), 1, 'assignee can see their own task');
select lives_ok($$select public.complete_action_item(current_setting('test.meeting_action')::uuid)$$, 'assignee can complete the task');
select tests.clear_auth();

insert into storage.objects (bucket_id, name, owner_id, metadata)
values (
  'documents',
  '32600000-0000-4000-8000-000000000001/32600000-0000-4000-8000-000000000003/32600000-0000-4000-8000-000000000002.pdf',
  current_setting('test.meeting_secretary'),
  '{"size":1024,"mimetype":"application/pdf"}'
);
select tests.authenticate_as(current_setting('test.meeting_secretary')::uuid, 'aal2');
select throws_ok($$
  select public.publish_minutes('32600000-0000-4000-8000-000000000002',
    '32600000-0000-4000-8000-000000000003', now() - interval '1 minute', now())
$$, 'P0001', 'meeting_minutes_changed', 'stale PDF cannot publish');
select lives_ok($$
  select public.publish_minutes(e.id, '32600000-0000-4000-8000-000000000003', m.updated_at, e.updated_at)
  from public.events e join public.meeting_minutes m on m.event_id = e.id
  where e.id = '32600000-0000-4000-8000-000000000002'
$$, 'secretary publishes the staged PDF');
select is((select d.access_level::text || ':' || f.system_code from public.documents d
  join public.document_folders f on f.id = d.folder_id where d.id = '32600000-0000-4000-8000-000000000003'),
  'board:minutes', 'PDF is saved to the board minutes folder');
select is((select count(*)::integer from public.document_versions where document_id = '32600000-0000-4000-8000-000000000003'),
  1, 'the initial document version is recorded');
select throws_ok($$select public.save_meeting_minutes('32600000-0000-4000-8000-000000000002', 'Ubah', '[]', '{}')$$,
  '42501', 'meeting_minutes_unavailable', 'published minutes cannot be edited');
select throws_ok($$select public.add_meeting_action_item('32600000-0000-4000-8000-000000000002', 'Tugas baru', current_setting('test.meeting_guest')::uuid, current_date)$$,
  '42501', 'meeting_minutes_unavailable', 'published minutes cannot receive new follow-ups');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.meeting_rw')::uuid, 'aal2');
select throws_ok($$select public.save_meeting_minutes('32600000-0000-4000-8000-000000000002', 'Ubah', '[]', '{}')$$,
  '42501', 'meeting_forbidden', 'only the secretary can write minutes');
select is((select count(*)::integer from public.meeting_minutes), 1, 'board members can read the minutes');
select tests.clear_auth();
select ok(not has_function_privilege('anon', 'public.publish_minutes(uuid,uuid,timestamptz,timestamptz)', 'execute'),
  'anon cannot execute publish_minutes');
select tests.authenticate_as(current_setting('test.meeting_guest')::uuid, 'aal1');
select is((select count(*)::integer from public.documents), 0, 'invitation does not give board document access');
select tests.clear_auth();

select * from finish();
rollback;
