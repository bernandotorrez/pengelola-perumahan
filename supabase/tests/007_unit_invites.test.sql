begin;
set search_path = public, extensions;
select plan(7);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
  v_unit_c12 uuid;
  v_unit_a3 uuid;
  v_rt1_head uuid;
  v_rt3_head uuid;
  v_new_user uuid;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_unit_a3 from public.units where estate_id = v_estate and label = 'A-3';

  v_rt1_head := tests.create_user('inv-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_rt3_head := tests.create_user('inv-rt3@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt3);
  v_new_user := tests.create_user('inv-new@kir2.test', null);

  perform set_config('test.rt1_head', v_rt1_head::text, true);
  perform set_config('test.rt3_head', v_rt3_head::text, true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.unit_a3', v_unit_a3::text, true);
  perform set_config('test.new_user', v_new_user::text, true);
end $$;

-- 1. Cross-RT ketua_rt cannot generate invite code for C-12 (RT 03)
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select throws_ok(
  $$ select public.generate_unit_invite_code(current_setting('test.unit_c12')::uuid) $$,
  '42501',
  'common.forbidden',
  'cross-RT ketua_rt cannot generate unit invite code'
);

-- 2. RT03 ketua_rt AAL1 rejected
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal1');
select throws_ok(
  $$ select public.generate_unit_invite_code(current_setting('test.unit_c12')::uuid) $$,
  '42501',
  'auth.mfa_required',
  'generate_unit_invite_code requires aal2'
);

-- 3. RT03 ketua_rt AAL2 generates invite code starting with KIR2-
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal2');
select set_config(
  'test.code_c12',
  public.generate_unit_invite_code(current_setting('test.unit_c12')::uuid),
  true
);
select ok(
  current_setting('test.code_c12') ~ '^KIR2-[A-Z0-9]{4}-[A-Z0-9]{4}$',
  'generate_unit_invite_code returns formatted KIR2-XXXX-XXXX code'
);

-- 4. Hash stored instead of plaintext
select tests.clear_auth();
select is(
  (select invite_code_hash <> current_setting('test.code_c12') from public.units where id = current_setting('test.unit_c12')::uuid),
  true,
  'units table stores hashed invite code, not plaintext'
);

-- 5. New user redeems code with lowercase/whitespace normalization
select tests.authenticate_as(current_setting('test.new_user')::uuid, 'aal1');
select is(
  (public.redeem_unit_invite_code('  ' || lower(current_setting('test.code_c12')) || ' ') ->> 'ok')::boolean,
  true,
  'new user successfully redeems normalized unit invite code'
);

-- 6. Profile estate_id set and unit_claims populated
select tests.clear_auth();
select ok(
  exists (
    select 1 from public.profiles
    where id = current_setting('test.new_user')::uuid
      and estate_id = '00000000-0000-0000-0000-000000000001'
  ) and exists (
    select 1 from private.unit_claims
    where user_id = current_setting('test.new_user')::uuid
      and unit_id = current_setting('test.unit_c12')::uuid
  ),
  'redemption sets profiles.estate_id and private.unit_claims'
);

-- 7. Five wrong guesses lock caller on 6th attempt
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal1');
do $$
declare
  i int;
  v_res jsonb;
begin
  for i in 1..5 loop
    v_res := public.redeem_unit_invite_code('KIR2-WRNG-000' || i::text);
  end loop;
end $$;
select is(
  public.redeem_unit_invite_code('KIR2-WRNG-0009') ->> 'error',
  'invite.locked',
  '5 failed invite code attempts trigger invite.locked'
);

select tests.clear_auth();
select * from finish();
rollback;
