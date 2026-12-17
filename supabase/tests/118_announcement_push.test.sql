begin;
set search_path = public, extensions;
select plan(5);

\set estate '00000000-0000-0000-0000-000000000001'
\set resident '11111111-1111-1111-1111-111111111111'
select tests.authenticate_as('11111111-1111-1111-1111-111111111107','aal2');
insert into public.announcements (estate_id,title,body_md,audience_type,send_push)
values (:'estate','Kerja bakti','**Minggu** pagi','all',false) returning id as ann \gset
select tests.clear_auth();
select is((select count(*) from public.notifications where data->>'announcement_id' = :'ann'),
  0::bigint, 'saving a draft never notifies');
select tests.authenticate_as('11111111-1111-1111-1111-111111111101','aal2');
select public.publish_announcement(:'ann');
select public.publish_announcement(:'ann');
select tests.clear_auth();
select is((select count(*) from public.notifications where data->>'announcement_id' = :'ann'
  and estate_id = :'estate' and user_id = :'resident' and push_requested
  and link = '/info/' || :'ann' and title = 'Kerja bakti' and body = 'Minggu pagi'),
  1::bigint, 'admin publishing an older draft twice queues one push with a detail link');

select tests.authenticate_as('11111111-1111-1111-1111-111111111105','aal2');
insert into public.announcements (estate_id,title,body_md,audience_type,audience_rt_ids,send_push)
select estate_id,'Jadwal ronda','Mulai besok','rts',array[id],false
from public.rts where estate_id = :'estate' and number = 3 returning id as scheduled \gset
select public.publish_announcement(:'scheduled',now()+interval '1 day');
select tests.clear_auth();
select is((select count(*) from public.notifications where data->>'announcement_id' = :'scheduled'),
  0::bigint, 'scheduled publication waits for its due date');
update public.announcements set publish_at = now()-interval '1 minute' where id = :'scheduled';
select private.publish_due_announcements();
select is((select count(*) from public.notifications where data->>'announcement_id' = :'scheduled'
  and user_id = :'resident' and push_requested),1::bigint,'RT publication reaches the intended resident once');
select is((select count(*) from public.notifications where data->>'announcement_id' = :'scheduled'
  and user_id = '11111111-1111-1111-1111-111111111101'),0::bigint,'unrelated staff are excluded');
select * from finish();
rollback;
