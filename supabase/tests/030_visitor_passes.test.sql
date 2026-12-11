begin;
set search_path = public, extensions;
select plan(16);

select set_config('tests.visitor_unit', (
  select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'
), true);
select set_config('tests.visitor_other_unit', (
  select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'
), true);

select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select set_config('tests.visitor_result', public.create_visitor_pass(
  p_unit_id => current_setting('tests.visitor_unit')::uuid,
  p_visitor_name => 'Tamu Sintetis pgTAP',
  p_type => 'guest',
  p_phone => '08000000000',
  p_plate => 'B 0000 TEST',
  p_purpose => 'Kunjungan uji',
  p_valid_from => now() - interval '1 hour',
  p_valid_until => now() + interval '2 hours',
  p_client_request_id => '46078940-728a-4d48-a3d7-51dc4fe7e85d'
)::text, true);
select matches(current_setting('tests.visitor_result')::jsonb ->> 'token',
  '^[A-Za-z0-9_-]{22}$', 'create returns a 16-byte base64url token');
select is(current_setting('tests.visitor_result')::jsonb ->> 'url',
  '/g/' || (current_setting('tests.visitor_result')::jsonb ->> 'token'),
  'QR target is the public visitor route');
select is(public.create_visitor_pass(
  p_unit_id => current_setting('tests.visitor_unit')::uuid,
  p_visitor_name => 'Tamu Sintetis pgTAP',
  p_type => 'guest',
  p_valid_from => now() - interval '1 hour',
  p_valid_until => now() + interval '2 hours',
  p_client_request_id => '46078940-728a-4d48-a3d7-51dc4fe7e85d'
), current_setting('tests.visitor_result')::jsonb, 'retry returns the original card and token');
select is((select count(*) from public.visitor_passes where visitor_name = 'Tamu Sintetis pgTAP'),
  1::bigint, 'retry creates just one card');
select throws_ok(
  $$ select public.create_visitor_pass(current_setting('tests.visitor_other_unit')::uuid,
    'Tamu Tidak Sah', 'guest', now(), now() + interval '1 hour') $$,
  '42501', null, 'resident cannot issue a card for a different house');
select throws_ok(
  $$ select public.create_visitor_pass(current_setting('tests.visitor_unit')::uuid,
    'Tamu Delapan Hari', 'guest', now(), now() + interval '8 days') $$,
  'P0001', 'visitors.invalid_window', 'validity is limited to seven days');
select is(current_setting('tests.visitor_result')::jsonb ->> 'pass_id',
  (select id::text from public.visitor_passes where visitor_name = 'Tamu Sintetis pgTAP'),
  'host can read own card');
select tests.clear_auth();

select is((select token_hash from public.visitor_passes where visitor_name = 'Tamu Sintetis pgTAP'),
  encode(extensions.digest(current_setting('tests.visitor_result')::jsonb ->> 'token', 'sha256'), 'hex'),
  'only the SHA-256 token hash is in the visitor record');
select ok(not exists (
  select 1 from private.idempotency_keys
  where rpc = 'create_visitor_pass'
    and result::text like '%' || (current_setting('tests.visitor_result')::jsonb ->> 'token') || '%'
), 'idempotency records do not retain the plaintext token');

select tests.authenticate_as('11111111-1111-1111-1111-111111111112');
select is((select count(*) from public.visitor_passes where visitor_name = 'Tamu Sintetis pgTAP'),
  0::bigint, 'unrelated resident cannot read the card');
select tests.clear_auth();

set local role anon;
select throws_ok($$ select id from public.visitor_passes $$,
  '42501', null, 'anonymous users cannot query the visitor table');
select throws_ok($$ select public.get_visitor_pass_public('AAAAAAAAAAAAAAAAAAAAAA', '192.0.2.11') $$,
  '42501', null, 'anonymous users cannot bypass the Edge Function');
reset role;

select is((select jsonb_agg(key order by key) from jsonb_object_keys(public.get_visitor_pass_public(
    current_setting('tests.visitor_result')::jsonb ->> 'token', '192.0.2.11'
  )) as keys(key)),
  '["block_code","estate_name","status","valid_from","valid_until","visitor_name"]'::jsonb,
  'public result contains only the allowed fields');
select is(public.get_visitor_pass_public('AAAAAAAAAAAAAAAAAAAAAA', '192.0.2.11') ->> 'status',
  'not_found', 'unknown token has no public details');
select tests.authenticate_as('11111111-1111-1111-1111-111111111111');
select public.cancel_visitor_pass((current_setting('tests.visitor_result')::jsonb ->> 'pass_id')::uuid);
select tests.clear_auth();
select is(public.get_visitor_pass_public(current_setting('tests.visitor_result')::jsonb ->> 'token',
  '192.0.2.11'), '{"status":"cancelled"}'::jsonb, 'cancelled cards hide visitor data');
insert into private.rate_limits (key, window_start, count)
values ('visitor_pass_public:192.0.2.12', date_trunc('minute', now()), 60);
select is(public.get_visitor_pass_public('AAAAAAAAAAAAAAAAAAAAAA', '192.0.2.12') ->> 'status',
  'rate_limited', 'the sixty-first request in one minute is blocked');

select * from finish();
rollback;
