begin;
set search_path = public, extensions;
select plan(9);

select set_config('test.reporter', tests.create_user(
  'push-guard-reporter@kir2.test', '00000000-0000-0000-0000-000000000001'
)::text, true);
select tests.make_resident(current_setting('test.reporter')::uuid, (
  select id from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-2'
));
select tests.authenticate_as(current_setting('test.reporter')::uuid);
select set_config('test.cancelled', public.trigger_panic() ->> 'id', true);
select public.cancel_panic(current_setting('test.cancelled')::uuid);
select set_config('test.open', public.trigger_panic() ->> 'id', true);
select tests.clear_auth();

-- A stage-less panic notification (cancel / close messages carry no stage) and a non-panic one, both pending.
select private.notify_users('00000000-0000-0000-0000-000000000001',
  array['11111111-1111-1111-1111-111111111109']::uuid[], 'panic', 'Info darurat', 'x', '/darurat',
  jsonb_build_object('event_id', current_setting('test.cancelled')), 'high', true);
select private.notify_users('00000000-0000-0000-0000-000000000001',
  array['11111111-1111-1111-1111-111111111109']::uuid[], 'umum', 'Pengumuman', 'x', '/notifikasi',
  '{}'::jsonb, 'normal', true);
-- One alarm of the running emergency is already 11 minutes old.
update public.notifications set created_at = created_at - interval '11 minutes'
where id = (select id from public.notifications
  where category = 'panic' and data ->> 'event_id' = current_setting('test.open') and data ? 'stage'
  order by id limit 1);

select is(private.request_push_dispatch(), false,
  'Dispatch reports false when the Vault has no project url or secret');

select ok(not exists (
  select 1 from public.notifications where category = 'panic' and data ? 'stage'
    and data ->> 'event_id' = current_setting('test.cancelled')
    and push_sent_at is null
), 'Alarm notifications of a cancelled emergency are never pushed');
select ok(exists (
  select 1 from public.notifications where category = 'panic' and data ? 'stage'
    and data ->> 'event_id' = current_setting('test.cancelled') and push_error = 'skipped_stale'
), 'A cancelled emergency leaves its alarm notifications marked as skipped');
select is((select count(*)::integer from public.notifications
  where category = 'panic' and data ? 'stage' and data ->> 'event_id' = current_setting('test.open')
    and push_sent_at is null), (select count(*)::integer - 1 from public.notifications
  where category = 'panic' and data ? 'stage' and data ->> 'event_id' = current_setting('test.open')),
  'Fresh alarms of a running emergency stay queued; only the stale one is skipped');
select is((select count(*)::integer from public.notifications
  where category = 'panic' and data ? 'stage' and data ->> 'event_id' = current_setting('test.open')
    and push_error = 'skipped_stale'), 1, 'An alarm older than ten minutes is skipped even for a running emergency');
select is((select push_sent_at is null from public.notifications where title = 'Info darurat'), true,
  'Panic messages without a stage (cancel and close notes) are left alone');
select is((select push_sent_at is null from public.notifications where title = 'Pengumuman'), true,
  'Notifications of other categories are left alone');

select ok(exists (
  select 1 from public.job_runs where job_name = 'push_dispatch' and status = 'failed'
    and estate_id is null and error like 'vault_not_configured%'
), 'An empty Vault is recorded as a failed push_dispatch job instead of failing silently');
select is((select count(*)::integer from public.job_runs where job_name = 'push_dispatch' and status = 'failed'), 1,
  'The same failure is not recorded again on every minute');

select * from finish();
rollback;
