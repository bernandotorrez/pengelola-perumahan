begin;
set search_path = public, extensions;
select plan(4);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_sek uuid;
  v_due_id uuid := gen_random_uuid();
  v_exp_id uuid := gen_random_uuid();
  v_processed integer;
begin
  v_sek := tests.create_user('cron-sek@kir2.test', v_estate, array['sekretaris']::public.app_role[]);

  insert into public.announcements (
    id, estate_id, author_id, title, body_md, category, audience_type, send_push, status, publish_at
  ) values (
    v_due_id,
    v_estate,
    v_sek,
    'Pemeliharaan Air Bersih',
    'Aliran air dimatikan pukul 09.00 WIB.',
    'general',
    'all',
    true,
    'scheduled',
    now() - interval '2 minutes'
  );

  insert into public.announcements (
    id, estate_id, author_id, title, body_md, category, audience_type, is_pinned, status, published_at, expires_at
  ) values (
    v_exp_id,
    v_estate,
    v_sek,
    'Promo Kedaluwarsa',
    'Sudah berakhir.',
    'general',
    'all',
    true,
    'published',
    now() - interval '7 days',
    now() - interval '1 minute'
  );

  v_processed := private.publish_due_announcements();

  perform set_config('test.due_id', v_due_id::text, true);
  perform set_config('test.exp_id', v_exp_id::text, true);
  perform set_config('test.processed', v_processed::text, true);
end $$;

select is(
  current_setting('test.processed')::int,
  2,
  'publish_due_announcements processes 1 scheduled and 1 expired announcement'
);

select is(
  (select status::text from public.announcements where id = current_setting('test.due_id')::uuid),
  'published',
  'due scheduled announcement transitions to published'
);

select ok(
  exists (
    select 1 from public.notifications
    where category = 'announcement'
      and data ->> 'announcement_id' = current_setting('test.due_id')
  ),
  'scheduled announcement fans out in-app notifications upon publish'
);

select is(
  (select status::text || ':' || is_pinned::text from public.announcements where id = current_setting('test.exp_id')::uuid),
  'archived:false',
  'expired announcement transitions to archived and clears is_pinned'
);

select tests.clear_auth();
select * from finish();
rollback;
