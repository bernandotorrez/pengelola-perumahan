begin;
set search_path = public, extensions;
select plan(14);

select set_config('discussion.user_a', tests.create_user('discussion.a@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select set_config('discussion.user_b', tests.create_user('discussion.b@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select set_config('discussion.user_c', tests.create_user('discussion.c@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select tests.make_resident(
  case label when 'C-1' then current_setting('discussion.user_a')::uuid
    when 'C-2' then current_setting('discussion.user_b')::uuid else current_setting('discussion.user_c')::uuid end, id)
from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label in ('C-1','C-2','C-3');

select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select public.save_poll('d3091111-aaaa-4111-8111-000000000001', 'Musyawarah kerja bakti',
  'single_choice',now() - interval '1 minute',now() + interval '1 hour', array['Pagi','Sore']);
select public.open_poll('d3091111-aaaa-4111-8111-000000000001');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select set_config('discussion.root', public.add_poll_comment('d3091111-aaaa-4111-8111-000000000001','Usul mulai pukul tujuh')::text, true);
select is((select block_code from public.list_poll_comments('d3091111-aaaa-4111-8111-000000000001')
  where id = current_setting('discussion.root')::uuid), 'C', 'A post shows the resident block');
select lives_ok($$select public.edit_poll_comment(current_setting('discussion.root')::uuid, 'Usul mulai pukul delapan')$$,
  'A resident may edit their comment during the first five minutes');
select throws_ok($$select public.flag_poll_comment(current_setting('discussion.root')::uuid)$$,
  '42501', 'common.forbidden', 'Authors cannot flag their own comments');
select tests.clear_auth();

select tests.authenticate_as(current_setting('discussion.user_a')::uuid);
select set_config('discussion.reply', public.add_poll_comment('d3091111-aaaa-4111-8111-000000000001',
 'Bisa ikut', current_setting('discussion.root')::uuid)::text, true);
select ok(current_setting('discussion.reply') <> '', 'An eligible resident can reply');
select throws_ok($$select public.add_poll_comment('d3091111-aaaa-4111-8111-000000000001',
  'Balasan kedua',current_setting('discussion.reply')::uuid)$$, 'P0001', 'voting.invalid_reply', 'Only one reply level is allowed');
select throws_ok($$select public.edit_poll_comment(current_setting('discussion.root')::uuid, 'Ubah komentar orang lain')$$,
  'P0001', 'voting.cannot_edit_comment', 'A resident cannot change another author comment');
select throws_ok($$select public.hide_poll_comment(current_setting('discussion.root')::uuid,'Sembunyikan')$$,
  '42501', 'common.forbidden', 'Residents cannot moderate comments');
select public.flag_poll_comment(current_setting('discussion.root')::uuid);
select public.flag_poll_comment(current_setting('discussion.root')::uuid);
select tests.clear_auth();
select is((select flag_count from public.poll_comments where id = current_setting('discussion.root')::uuid), 1,
  'Duplicate reports from one account count once');
select tests.authenticate_as(current_setting('discussion.user_b')::uuid);
select public.flag_poll_comment(current_setting('discussion.root')::uuid);
select tests.clear_auth();
select tests.authenticate_as(current_setting('discussion.user_c')::uuid);
select public.flag_poll_comment(current_setting('discussion.root')::uuid);
select is((select count(*) from public.list_poll_comments('d3091111-aaaa-4111-8111-000000000001')
  where id = current_setting('discussion.root')::uuid), 0::bigint, 'Three independent flags conceal the comment');
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select ok((select hidden from public.list_poll_comments('d3091111-aaaa-4111-8111-000000000001')
  where id = current_setting('discussion.root')::uuid), 'An author can see that their own comment is hidden');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select lives_ok($$select public.hide_poll_comment(current_setting('discussion.reply')::uuid,'Isi tidak sesuai musyawarah')$$,
  'An authorized moderator can hide a reply');
select tests.clear_auth();
update public.poll_comments set created_at = now() - interval '6 minutes' where id = current_setting('discussion.reply')::uuid;
select tests.authenticate_as(current_setting('discussion.user_a')::uuid);
select throws_ok($$select public.edit_poll_comment(current_setting('discussion.reply')::uuid,'Perubahan')$$,
  'P0001','voting.cannot_edit_comment','An author cannot change a moderated comment');
select tests.clear_auth();
select ok(not has_function_privilege('anon','public.add_poll_comment(uuid,text,uuid)','execute'), 'The anonymous role cannot post');
select ok(not has_function_privilege('anon','public.list_poll_comments(uuid,timestamptz,uuid)','execute'), 'The anonymous role cannot read discussion');
select * from finish();
rollback;
