begin;
set search_path = public, extensions;
select plan(8);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_u1 uuid;
  v_u2 uuid;
begin
  v_u1 := tests.create_user('notif1@kir2.test', v_estate);
  v_u2 := tests.create_user('notif2@kir2.test', v_estate);
  perform set_config('test.u1', v_u1::text, true);
  perform set_config('test.u2', v_u2::text, true);
end $$;

select tests.authenticate_as(current_setting('test.u1')::uuid);

-- 1. Billing/panic push cannot be disabled
select throws_ok(
  $$ insert into public.notification_preferences (user_id, category, push_enabled)
     values (auth.uid(), 'billing', false) $$,
  '23514',
  null,
  'billing push cannot be disabled'
);

-- 2. Optional announcement push can be disabled
insert into public.notification_preferences (user_id, category, push_enabled)
values (auth.uid(), 'announcement', false);

select is(
  (select push_enabled from public.notification_preferences where user_id = auth.uid() and category = 'announcement'),
  false,
  'user can disable optional announcement push'
);

-- 3. Authenticated users cannot directly insert notifications
select throws_ok(
  $$ insert into public.notifications (estate_id, user_id, category, title, body)
     values ('00000000-0000-0000-0000-000000000001', auth.uid(), 'system', 'Forged', 'Body') $$,
  '42501',
  null,
  'direct insert into notifications blocked for authenticated'
);

select tests.clear_auth();

-- 4. private.notify_users deduplicates recipient user_ids
select is(
  private.notify_users(
    '00000000-0000-0000-0000-000000000001'::uuid,
    array[current_setting('test.u1')::uuid, current_setting('test.u2')::uuid, current_setting('test.u1')::uuid],
    'announcement',
    'Info Baru',
    'Kerja bakti Minggu pagi',
    '/info'
  ),
  2,
  'notify_users deduplicates recipient user_ids'
);

-- 5. push_requested respects user preferences
select ok(
  exists (
    select 1 from public.notifications
    where user_id = current_setting('test.u1')::uuid and category = 'announcement' and push_requested = false
  ) and exists (
    select 1 from public.notifications
    where user_id = current_setting('test.u2')::uuid and category = 'announcement' and push_requested = true
  ),
  'notify_users respects notification_preferences.push_enabled'
);

select tests.authenticate_as(current_setting('test.u2')::uuid);

-- 6. User isolation: u2 cannot see u1 notifications
select is(
  (select count(*)::int from public.notifications where user_id = current_setting('test.u1')::uuid),
  0,
  'notifications isolated by user_id RLS'
);

-- 7. mark_all_notifications_read marks caller unread notifications
select is(
  public.mark_all_notifications_read(),
  1,
  'mark_all_notifications_read marks only caller unread rows'
);

-- 8. Client cannot update non-read_at columns on own notifications
select throws_ok(
  $$ update public.notifications set title = 'Hacked' where user_id = auth.uid() $$,
  '42501',
  null,
  'column-level update restricts client to read_at only'
);

select tests.clear_auth();
select * from finish();
rollback;
