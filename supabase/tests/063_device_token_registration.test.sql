begin;
set search_path = public, extensions;
select plan(10);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_u1 uuid; v_u2 uuid;
begin
  v_u1 := tests.create_user('push1@kir2.test', v_estate, '{}', null, 'Pengguna Push Satu');
  v_u2 := tests.create_user('push2@kir2.test', v_estate, '{}', null, 'Pengguna Push Dua');
  perform set_config('test.u1', v_u1::text, true);
  perform set_config('test.u2', v_u2::text, true);
end $$;

select tests.authenticate_as(current_setting('test.u1')::uuid);
select isnt(public.register_device_token('web-token-0000000000000000001', 'web', '1.0.0'), null, 'a user registers a web token');
select is((select count(*)::integer from public.device_tokens where token = 'web-token-0000000000000000001'
  and user_id = current_setting('test.u1')::uuid and estate_id = '00000000-0000-0000-0000-000000000001'), 1,
  'the token is stored for the caller and their estate');
select lives_ok($$ select public.register_device_token('web-token-0000000000000000001', 'web', '1.0.1') $$, 'registering the same token twice is idempotent');
select is((select count(*)::integer from public.device_tokens where token = 'web-token-0000000000000000001'), 1, 'no duplicate rows are created');
select throws_ok($$ select public.register_device_token('short', 'web', null) $$, 'P0001', 'push.invalid_token', 'short tokens are rejected');

-- Same browser, different account: the token moves to the new owner.
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.u2')::uuid);
select lives_ok($$ select public.register_device_token('web-token-0000000000000000001', 'web', '1.0.1') $$, 'a token can be re-claimed by the next account on the same device');
select is((select user_id from public.device_tokens where token = 'web-token-0000000000000000001'), current_setting('test.u2')::uuid, 'the token now belongs to the new account');

select public.unregister_device_token('web-token-0000000000000000001');
select is((select count(*)::integer from public.device_tokens where token = 'web-token-0000000000000000001'), 0, 'the owner can unregister the token');

select tests.clear_auth();
select tests.authenticate_as(current_setting('test.u1')::uuid);
select public.register_device_token('web-token-0000000000000000002', 'web', null);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.u2')::uuid);
select public.unregister_device_token('web-token-0000000000000000002');
select tests.clear_auth();
select is((select count(*)::integer from public.device_tokens where token = 'web-token-0000000000000000002'), 1, 'another user cannot unregister a token they do not own');

select tests.clear_auth();
select ok(not has_function_privilege('anon', 'public.register_device_token(text, public.device_platform, text)', 'execute'),
  'anonymous callers cannot register tokens');

select * from finish();
rollback;
