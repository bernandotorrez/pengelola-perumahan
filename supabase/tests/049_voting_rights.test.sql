begin;
set search_path = public, extensions;
select plan(20);

insert into public.estates (id, name, slug, short_code) values
  ('a5800000-0000-4000-8000-000000000001', 'Estate Delegasi', 'delegate-test', 'DLGT'),
  ('a5800000-0000-4000-8000-000000000002', 'Estate Lain', 'delegate-other', 'DLGO');
insert into public.estate_settings (estate_id) values
  ('a5800000-0000-4000-8000-000000000001'),
  ('a5800000-0000-4000-8000-000000000002') on conflict (estate_id) do nothing;
insert into public.rts (id, estate_id, number) values
  ('a5800000-0000-4000-8000-000000000003', 'a5800000-0000-4000-8000-000000000001', 1);
insert into public.blocks (id, estate_id, rt_id, code) values
  ('a5800000-0000-4000-8000-000000000004', 'a5800000-0000-4000-8000-000000000001', 'a5800000-0000-4000-8000-000000000003', 'A');
insert into public.units (id, estate_id, rt_id, block_id, number, label) values
  ('a5800000-0000-4000-8000-000000000005', 'a5800000-0000-4000-8000-000000000001', 'a5800000-0000-4000-8000-000000000003', 'a5800000-0000-4000-8000-000000000004', '1', 'A-1');

select set_config('test.rights_head', tests.create_user(
  'test-voting-head@kir2.test', 'a5800000-0000-4000-8000-000000000001')::text, true);
select set_config('test.rights_home', tests.make_resident(
  current_setting('test.rights_head')::uuid, 'a5800000-0000-4000-8000-000000000005')::text, true);
select set_config('test.rights_old_claims', tests.build_claims(current_setting('test.rights_head')::uuid)::text, true);
select set_config('test.rights_rt', tests.create_user(
  'test-voting-rt@kir2.test', 'a5800000-0000-4000-8000-000000000001',
  '{ketua_rt}', 'a5800000-0000-4000-8000-000000000003')::text, true);
select set_config('test.rights_admin', tests.create_user(
  'test-voting-admin@kir2.test', 'a5800000-0000-4000-8000-000000000001', '{super_admin}')::text, true);

insert into public.residents (id, estate_id, household_id, full_name, relationship, birth_date, is_active)
values
  ('a5800000-0000-4000-8000-000000000006', 'a5800000-0000-4000-8000-000000000001', current_setting('test.rights_home')::uuid,
    'Anggota Tepat 17', 'child', (((now() at time zone 'Asia/Jakarta')::date) - interval '17 years')::date, true),
  ('a5800000-0000-4000-8000-000000000007', 'a5800000-0000-4000-8000-000000000001', current_setting('test.rights_home')::uuid,
    'Anggota Tanpa Tanggal Lahir', 'child', null, true),
  ('a5800000-0000-4000-8000-000000000008', 'a5800000-0000-4000-8000-000000000001', current_setting('test.rights_home')::uuid,
    'Anggota Nonaktif', 'child', date '1995-05-12', false);

select tests.authenticate_as(current_setting('test.rights_head')::uuid, 'aal1');
select throws_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    '{"voting_delegate_resident_id":"a5800000-0000-4000-8000-000000000007"}')$$,
  'P0001', 'household.delegate_not_adult', 'missing birth date cannot establish eligibility');
select throws_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    '{"voting_delegate_resident_id":"a5800000-0000-4000-8000-000000000008"}')$$,
  'P0001', 'common.not_found', 'inactive family members cannot be nominated');
select throws_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    jsonb_build_object('voting_delegate_resident_id',
      (select head_resident_id from public.households where id = current_setting('test.rights_home')::uuid)))$$,
  'P0001', 'common.invalid_input', 'head cannot delegate to themselves');
select lives_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    '{"voting_delegate_resident_id":"a5800000-0000-4000-8000-000000000006"}')$$,
  'head can nominate a member on their seventeenth birthday without a linked account');
select is(
  (select voting_delegate_resident_id from public.households where id = current_setting('test.rights_home')::uuid),
  'a5800000-0000-4000-8000-000000000006'::uuid, 'nomination is stored');
select lives_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    '{"voting_delegate_resident_id":null}')$$,
  'head can revoke a nomination');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.rights_rt')::uuid, 'aal2');
select throws_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    '{"voting_delegate_resident_id":"a5800000-0000-4000-8000-000000000006"}')$$,
  '42501', null, 'RT access to ordinary household fields does not authorize voting delegation');
select lives_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid, '{"occupancy":"tenant"}')$$,
  'ordinary updates by authorized RT still work');
with updated as (update public.estate_settings set voting_right = 'owner' returning estate_id)
select is((select count(*)::int from updated), 0, 'RT cannot change voting rights settings');
select tests.clear_auth();

update public.households set status = 'moved_out' where id = current_setting('test.rights_home')::uuid;
select tests.authenticate_as(current_setting('test.rights_head')::uuid, 'aal1');
select set_config('request.jwt.claims', current_setting('test.rights_old_claims'), true);
select throws_ok(
  $$select public.update_household(current_setting('test.rights_home')::uuid,
    '{"voting_delegate_resident_id":"a5800000-0000-4000-8000-000000000006"}')$$,
  '42501', null, 'stale head token cannot manage a household that moved out');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.rights_admin')::uuid, 'aal1');
with updated as (update public.estate_settings set voting_right = 'owner' returning estate_id)
select is((select count(*)::int from updated), 0, 'super admin without MFA cannot change voting rights');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.rights_admin')::uuid, 'aal2');
with updated as (
  update public.estate_settings set voting_right = 'owner'
  where estate_id = 'a5800000-0000-4000-8000-000000000001' returning voting_right
)
select is((select voting_right::text from updated), 'owner', 'super admin with MFA can choose owner rights');
with updated as (
  update public.estate_settings set voting_right = 'owner'
  where estate_id = 'a5800000-0000-4000-8000-000000000002' returning estate_id
)
select is((select count(*)::int from updated), 0, 'super admin cannot change another estate');
select tests.clear_auth();

update public.user_roles set revoked_at = now() where user_id = current_setting('test.rights_admin')::uuid;
select tests.authenticate_as(current_setting('test.rights_admin')::uuid, 'aal2');
select set_config('request.jwt.claims', (auth.jwt() || '{"roles":["super_admin"]}')::text, true);
with updated as (update public.estate_settings set voting_right = 'occupant' returning estate_id)
select is((select count(*)::int from updated), 0, 'revocation blocks a previously issued admin claim');
select tests.clear_auth();
select is((select voting_right::text from public.estate_settings where estate_id = 'a5800000-0000-4000-8000-000000000001'),
  'owner', 'successful setting is persisted');

-- Delegation end to end: the delegate (not the head) represents the house in an occupant-mode poll.
update public.estate_settings set voting_right = 'occupant'
  where estate_id = 'a5800000-0000-4000-8000-000000000001';
insert into public.units (id, estate_id, rt_id, block_id, number, label) values
  ('a5800000-0000-4000-8000-000000000010', 'a5800000-0000-4000-8000-000000000001',
   'a5800000-0000-4000-8000-000000000003', 'a5800000-0000-4000-8000-000000000004', '2', 'A-2');
select set_config('test.vote_head', tests.create_user(
  'test-vote-head2@kir2.test', 'a5800000-0000-4000-8000-000000000001')::text, true);
select set_config('test.vote_delegate', tests.create_user(
  'test-vote-delegate@kir2.test', 'a5800000-0000-4000-8000-000000000001')::text, true);
select set_config('test.vote_admin', tests.create_user(
  'test-vote-admin2@kir2.test', 'a5800000-0000-4000-8000-000000000001', '{super_admin}')::text, true);
select set_config('test.vote_home', tests.make_resident(
  current_setting('test.vote_head')::uuid, 'a5800000-0000-4000-8000-000000000010')::text, true);
insert into public.residents (id, estate_id, household_id, user_id, full_name, relationship, birth_date, is_active)
values ('a5800000-0000-4000-8000-000000000011', 'a5800000-0000-4000-8000-000000000001',
  current_setting('test.vote_home')::uuid, current_setting('test.vote_delegate')::uuid,
  'Delegasi Dewasa', 'child', date '1990-01-01', true);

select tests.authenticate_as(current_setting('test.vote_head')::uuid, 'aal1');
select public.update_household(current_setting('test.vote_home')::uuid,
  '{"voting_delegate_resident_id":"a5800000-0000-4000-8000-000000000011"}');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.vote_admin')::uuid, 'aal2');
select public.save_poll(p_id => 'a5800000-0000-4000-8000-000000000012', p_title => 'Uji delegasi suara',
  p_type => 'single_choice', p_opens_at => now() - interval '1 minute', p_closes_at => now() + interval '1 hour',
  p_options => array['Setuju', 'Tidak']);
select lives_ok($$select public.open_poll('a5800000-0000-4000-8000-000000000012')$$,
  'a poll can open with a delegating house in the snapshot');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.vote_head')::uuid, 'aal1');
select is((select can_vote from public.my_vote_status('a5800000-0000-4000-8000-000000000012')), false,
  'the head cannot vote while the delegation is active');
select throws_ok($$select public.cast_vote('a5800000-0000-4000-8000-000000000012',
  array[(select id from public.poll_options where poll_id = 'a5800000-0000-4000-8000-000000000012' limit 1)])$$,
  'P0001', 'voting.ineligible', 'the head is rejected by cast_vote while delegating');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.vote_delegate')::uuid, 'aal1');
select is((select can_vote from public.my_vote_status('a5800000-0000-4000-8000-000000000012')), true,
  'the linked adult delegate can vote');
select lives_ok($$select public.cast_vote('a5800000-0000-4000-8000-000000000012',
  array[(select id from public.poll_options where poll_id = 'a5800000-0000-4000-8000-000000000012' limit 1)])$$,
  'the delegate casts the house vote');
select tests.clear_auth();

select * from finish();
rollback;
