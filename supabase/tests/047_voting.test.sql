begin;
set search_path = public, extensions;
select plan(14);

select set_config('vote.user_a', tests.create_user('vote.a@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select set_config('vote.user_b', tests.create_user('vote.b@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select tests.make_resident(current_setting('vote.user_a')::uuid, id) from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1';
select tests.make_resident(current_setting('vote.user_b')::uuid, id) from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-2';

select tests.authenticate_as('11111111-1111-1111-1111-111111111105', 'aal2');
select lives_ok($$select public.save_poll(
  p_id => 'd3081111-aaaa-4111-8111-000000000001', p_title => 'Jadwal kerja bakti',
  p_type => 'single_choice', p_opens_at => now() - interval '1 minute', p_closes_at => now() + interval '1 hour',
  p_options => array['Pagi','Sore'], p_results_visibility => 'live',
  p_audience_rt_ids => (select array[rt_id] from public.units where label = 'C-12'
    and estate_id = '00000000-0000-0000-0000-000000000001')
)$$, 'An RT chair may create a poll for their own RT');
select lives_ok($$select public.open_poll('d3081111-aaaa-4111-8111-000000000001')$$, 'Opening snapshots eligible households');
select throws_ok($$select public.save_poll(
  'd3081111-aaaa-4111-8111-000000000001', 'Jadwal diubah', 'single_choice',
  now(), now() + interval '1 hour', array['Satu','Dua'],
  p_audience_rt_ids => (select array[rt_id] from public.units where label = 'C-12'
    and estate_id = '00000000-0000-0000-0000-000000000001')
)$$, 'P0001', 'voting.draft_required', 'Options are immutable after opening');
select set_config('vote.option', (select id::text from public.poll_options
  where poll_id = 'd3081111-aaaa-4111-8111-000000000001' and label = 'Pagi'), true);
select tests.clear_auth();

select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select lives_ok($$select public.cast_vote('d3081111-aaaa-4111-8111-000000000001',
  array[current_setting('vote.option')::uuid], 'd3081111-aaaa-4111-8111-000000000002')$$, 'A verified representative can cast one vote');
select lives_ok($$select public.cast_vote('d3081111-aaaa-4111-8111-000000000001',
  array[current_setting('vote.option')::uuid], 'd3081111-aaaa-4111-8111-000000000002')$$, 'Retrying a submitted request does not insert another ballot');
select throws_ok($$select public.cast_vote('d3081111-aaaa-4111-8111-000000000001',
  array[current_setting('vote.option')::uuid], 'd3081111-aaaa-4111-8111-000000000003')$$,
  'P0001', 'voting.already_voted', 'A second submission for the same house is rejected');
select is(public.get_poll_results('d3081111-aaaa-4111-8111-000000000001')->'options', 'null'::jsonb,
  'Live results with fewer than three voting houses conceal the options');
select throws_ok($$select id from public.poll_ballots$$, '42501', null, 'A resident cannot select ballots');
select tests.clear_auth();
select tests.authenticate_as(current_setting('vote.user_a')::uuid);
select public.cast_vote('d3081111-aaaa-4111-8111-000000000001', array[current_setting('vote.option')::uuid]);
select tests.clear_auth();
select tests.authenticate_as(current_setting('vote.user_b')::uuid);
select public.cast_vote('d3081111-aaaa-4111-8111-000000000001', array[current_setting('vote.option')::uuid]);
select is((public.get_poll_results('d3081111-aaaa-4111-8111-000000000001')->'options'->0->>'votes')::integer,
  3, 'Live results aggregate the private buffer');
select tests.clear_auth();
select is(private.flush_ballot_buffer(), 3, 'The cron flush moves each buffered choice once');
select is(private.flush_ballot_buffer(), 0, 'Repeating the flush cannot double-count choices');
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select throws_ok($$select id from public.poll_ballots$$, '42501', null, 'An AAL2 super admin cannot select ballots');
select is((public.get_poll_results('d3081111-aaaa-4111-8111-000000000001')->'options'->0->>'votes')::integer,
  3, 'Flushing the buffer preserves the aggregate');
select lives_ok($$select public.close_poll_early('d3081111-aaaa-4111-8111-000000000001', 'Musyawarah selesai')$$,
  'An authorized manager can close a poll with a reason');
select tests.clear_auth();
select * from finish();
rollback;
