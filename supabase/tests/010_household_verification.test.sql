begin;
set search_path = public, extensions;
select plan(6);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
  v_unit_d2 uuid;
  v_rt1_head uuid;
  v_rt3_head uuid;
  v_applicant uuid;
  v_hh uuid;
  v_code text;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;
  select id into v_unit_d2 from public.units where estate_id = v_estate and rt_id = v_rt3 order by label offset 1 limit 1;

  v_rt1_head := tests.create_user('ver-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_rt3_head := tests.create_user('ver-rt3@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt3);
  v_applicant := tests.create_user('ver-app@kir2.test', null, '{}'::public.app_role[], null, 'Dewi Kartika');

  perform tests.authenticate_as(v_rt3_head, 'aal2');
  v_code := public.generate_unit_invite_code(v_unit_d2);
  perform tests.clear_auth();

  perform tests.authenticate_as(v_applicant, 'aal1');
  perform public.redeem_unit_invite_code(v_code);
  v_hh := public.submit_household(
    v_unit_d2,
    'owner',
    current_date,
    '[{"full_name":"Dewi Kartika","relationship":"head"}]'::jsonb
  );
  perform tests.clear_auth();

  perform set_config('test.rt1_head', v_rt1_head::text, true);
  perform set_config('test.rt3_head', v_rt3_head::text, true);
  perform set_config('test.applicant', v_applicant::text, true);
  perform set_config('test.hh', v_hh::text, true);
end $$;

-- 1. Cross-RT ketua_rt blocked
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select throws_ok(
  $$ select public.verify_household(current_setting('test.hh')::uuid, 'approve') $$,
  '42501',
  'common.forbidden',
  'cross-RT ketua_rt cannot verify household'
);

-- 2. RT03 ketua_rt AAL1 blocked
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal1');
select throws_ok(
  $$ select public.verify_household(current_setting('test.hh')::uuid, 'approve') $$,
  '42501',
  'auth.mfa_required',
  'verify_household requires aal2'
);

-- 3. Reject without valid reason rejected
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal2');
select throws_ok(
  $$ select public.verify_household(current_setting('test.hh')::uuid, 'reject', 'no') $$,
  'P0001',
  'common.invalid_input',
  'reject requires reason >= 5 characters'
);

-- 4. Approve household sets status verified and updates applicant JWT claims
select public.verify_household(current_setting('test.hh')::uuid, 'approve');
select is(
  (select status::text from public.households where id = current_setting('test.hh')::uuid),
  'verified',
  'verify_household transitions status to verified'
);

-- 5. Applicant JWT claims now contain 'warga' role & household_id
select ok(
  (tests.build_claims(current_setting('test.applicant')::uuid) -> 'roles') ? 'warga'
  and (tests.build_claims(current_setting('test.applicant')::uuid) ->> 'household_id')::uuid
      = current_setting('test.hh')::uuid,
  'verified applicant JWT claims acquire warga role and household_id'
);

-- 6. Cannot verify same household twice
select throws_ok(
  $$ select public.verify_household(current_setting('test.hh')::uuid, 'approve') $$,
  'P0001',
  'household.not_pending',
  'double verification throws household.not_pending'
);

select tests.clear_auth();
select * from finish();
rollback;
