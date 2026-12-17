begin;
set search_path = public, extensions;
select plan(13);

\set estate '00000000-0000-0000-0000-000000000001'
\set treasurer '11111111-1111-1111-1111-111111111106'
\set resident '11111111-1111-1111-1111-111111111111'
select tests.create_user('wakil117@kir2.test', :'estate', '{}', null, 'Dina') as deputy \gset
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select public.create_estate_role('Wakil Ketua', null, array['ketua_rw']::public.app_role[]) as title \gset
select public.assign_estate_role(:'deputy', :'title');
select public.set_role_labels('{"ketua_rw":"Ketua Lingkungan"}');
select public.set_approval_rules('levy_publish', format(
  '[{"amount_from":0,"amount_to":null,"levels":[["bendahara","custom:%s"],"ketua_rw"]}]', :'title'
)::jsonb);

select tests.authenticate_as(:'treasurer', 'aal2');
select public.create_levy('Draf lama', null, 50000, '2042-06-10', null, null) as archived \gset
select public.archive_levy(:'archived');
select is((select count(*) from public.list_admin_levies() where id = :'archived'),
  0::bigint, 'discarded drafts stay out of the card list');
select public.create_levy('Perbaikan gerbang', null, 50000, '2042-06-10', null, null) as levy \gset
select is(public.publish_levy(:'levy'), -1, 'publishing requests approval');
select id as request from public.approval_requests where ref_id = :'levy' \gset
select is((select approval_level from public.list_admin_levies() where id = :'levy'), 1, 'level one is active');
select is((select approvers from public.list_admin_levies() where id = :'levy'),
  array['Dina (Wakil Ketua)'], 'shows the custom role holder and excludes the requesting treasurer');

select tests.authenticate_as(:'resident');
select is((select count(*) from public.list_admin_levies()), 0::bigint, 'residents cannot list admin cards');
select tests.authenticate_as(:'deputy', 'aal2');
select public.decide_approval_request(:'request', 'approve');
select tests.authenticate_as(:'treasurer', 'aal2');
select is((select approval_level from public.list_admin_levies() where id = :'levy'), 2, 'the card advances');
select is((select approvers from public.list_admin_levies() where id = :'levy'),
  array['Pak Ketua RW (Ketua Lingkungan)'], 'uses the estate title and excludes the previous approver');
select tests.clear_auth();
select is((select count(*) from public.notifications where category = 'billing' and data ->> 'levy_id' = :'levy'),
  0::bigint, 'no billing notification before final approval');

select tests.authenticate_as('11111111-1111-1111-1111-111111111102', 'aal2');
select public.decide_approval_request(:'request', 'approve');
select tests.authenticate_as(:'treasurer', 'aal2');
select ok((select status = 'published' and approval_level = 0 and approvers = '{}'
  from public.list_admin_levies() where id = :'levy'), 'the card is published with no pending approvers');
select is(public.generate_monthly_bills(:'estate', '2042-06-01'), 60, 'manual IPL issuance');
select is(public.generate_monthly_bills(:'estate', '2042-06-01'), 0, 'retry creates no new bills');
select tests.clear_auth();
select is((select count(*) from public.notifications n join public.bills b
  on b.estate_id = n.estate_id and b.id::text = n.data ->> 'bill_id'
  where b.levy_id = :'levy' and n.user_id = :'resident' and n.category = 'billing'
    and n.link = '/tagihan' and n.push_requested and n.push_sent_at is null),
  1::bigint, 'final approval queues one push linked to the resident bill');
select is((select count(*) from public.notifications where estate_id = :'estate' and user_id = :'resident'
  and category = 'billing' and data ->> 'period' = '2042-06-01' and link = '/tagihan'
  and push_requested and push_sent_at is null), 1::bigint, 'manual IPL issuance and retry queue one push');

select * from finish();
rollback;
