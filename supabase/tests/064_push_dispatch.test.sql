begin;
set search_path = public, extensions;
select plan(5);

select has_function('private', 'request_push_dispatch', array[]::text[], 'dispatcher exists');

select ok(
  not has_function_privilege('authenticated', 'private.request_push_dispatch()', 'execute'),
  'signed-in users cannot trigger the dispatcher'
);

select is(
  (select count(*)::int from cron.job where jobname = 'push_dispatch'),
  1,
  'push_dispatch cron job is scheduled'
);

-- Nothing pending => returns false without touching the network.
update public.notifications set push_sent_at = now() where push_requested and push_sent_at is null;
select is(private.request_push_dispatch(), false, 'no pending push means no request');

-- Pending push but no Vault secrets => still no request (unconfigured environment).
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_user uuid;
begin
  v_user := tests.create_user('push.dispatch@kir2.test', v_estate, '{}', null, 'Warga Push');
  insert into public.notifications (estate_id, user_id, category, title, body, push_requested)
  values (v_estate, v_user, 'announcement', 'Uji push', 'Isi uji', true);
  delete from vault.secrets where name in ('supabase_project_url', 'internal_function_secret');
end $$;
select is(private.request_push_dispatch(), false, 'pending push without Vault secrets sends nothing');

select * from finish();
rollback;
