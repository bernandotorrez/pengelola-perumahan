begin;
set search_path = public, extensions;
select plan(5);

do $$
declare
  v_u1 uuid;
  v_u2 uuid;
begin
  v_u1 := tests.create_user('consent1@kir2.test', null);
  v_u2 := tests.create_user('consent2@kir2.test', null);
  perform set_config('test.u1', v_u1::text, true);
  perform set_config('test.u2', v_u2::text, true);
end $$;

select tests.authenticate_as(current_setting('test.u1')::uuid);

select is(
  (select theme from public.profiles where id = auth.uid()),
  'light',
  'new profiles default to the light theme'
);

-- 1. Can update own consent & appearance
update public.profiles
set privacy_consent_version = '2026-12-v1',
    privacy_consent_at = now(),
    theme = 'dark',
    text_scale = 1.25
where id = auth.uid();

select is(
  (select privacy_consent_version from public.profiles where id = auth.uid()),
  '2026-12-v1',
  'user can update own privacy consent'
);

-- 2. Cannot update claims_version
select throws_ok(
  $$ update public.profiles set claims_version = 99 where id = auth.uid() $$,
  '42501',
  null,
  'user cannot update own claims_version'
);

-- 3. Cannot update estate_id directly
select throws_ok(
  $$ update public.profiles set estate_id = gen_random_uuid() where id = auth.uid() $$,
  '42501',
  null,
  'user cannot update own estate_id'
);

-- 4. Cannot update another user's profile
update public.profiles
set full_name = 'Hacked Name'
where id = current_setting('test.u2')::uuid;

select tests.clear_auth();

select is(
  (select full_name from public.profiles where id = current_setting('test.u2')::uuid),
  'consent2',
  'user cannot update another user profile'
);

select * from finish();
rollback;
