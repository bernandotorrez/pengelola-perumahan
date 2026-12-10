begin;
set search_path = public, extensions;
select plan(8);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
  v_unit_c12 uuid;
  v_unit_a3 uuid;
  v_rt1_head uuid;
  v_rt3_head uuid;
  v_admin uuid;
  v_head_u uuid;
  v_other_u uuid;
  v_hh_c12 uuid;
  v_hh_a3 uuid;
  v_res_c12 uuid;
  v_res_a3 uuid;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  select id into v_unit_a3 from public.units where estate_id = v_estate and label = 'A-3';

  v_rt1_head := tests.create_user('vault-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_rt3_head := tests.create_user('vault-rt3@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt3);
  v_admin := tests.create_user('vault-admin@kir2.test', v_estate, array['super_admin']::public.app_role[]);
  v_head_u := tests.create_user('vault-head@kir2.test', v_estate);
  v_other_u := tests.create_user('vault-other@kir2.test', v_estate);

  v_hh_c12 := tests.make_resident(v_head_u, v_unit_c12, 'verified', true);
  v_hh_a3 := tests.make_resident(v_other_u, v_unit_a3, 'verified', true);
  select id into v_res_c12 from public.residents where household_id = v_hh_c12 limit 1;
  select id into v_res_a3 from public.residents where household_id = v_hh_a3 limit 1;

  perform set_config('test.rt1_head', v_rt1_head::text, true);
  perform set_config('test.rt3_head', v_rt3_head::text, true);
  perform set_config('test.admin', v_admin::text, true);
  perform set_config('test.head_u', v_head_u::text, true);
  perform set_config('test.other_u', v_other_u::text, true);
  perform set_config('test.hh_c12', v_hh_c12::text, true);
  perform set_config('test.res_c12', v_res_c12::text, true);
  perform set_config('test.res_a3', v_res_a3::text, true);
end $$;

-- 1. Head of household sets NIK and gets masked format back
select tests.authenticate_as(current_setting('test.head_u')::uuid, 'aal1');
select is(
  public.set_resident_identity(current_setting('test.res_c12')::uuid, '3201010101011234'),
  '3201••••••••1234',
  'set_resident_identity encrypts NIK and returns masked form'
);

-- 2. Duplicate NIK across residents raises residents.nik_duplicate
select tests.authenticate_as(current_setting('test.other_u')::uuid, 'aal1');
select throws_ok(
  $$ select public.set_resident_identity(current_setting('test.res_a3')::uuid, '3201010101011234') $$,
  '23505',
  'residents.nik_duplicate',
  'duplicate NIK across active residents rejected'
);

-- 3. super_admin AAL2 CANNOT reveal NIK unless also ketua_rt of that RT, and failure is logged
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is(
  public.reveal_resident_identity(current_setting('test.res_c12')::uuid, 'data_verification') ->> 'error',
  'identity.forbidden',
  'super_admin cannot reveal resident NIK'
);

-- 4. Cross-RT ketua_rt01 AAL2 rejected & failure audit persisted
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select is(
  public.reveal_resident_identity(current_setting('test.res_c12')::uuid, 'cover_letter') ->> 'error',
  'identity.forbidden',
  'cross-RT ketua_rt cannot reveal NIK'
);

-- 5. RT03 ketua_rt AAL1 rejected with auth.mfa_required
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal1');
select is(
  public.reveal_resident_identity(current_setting('test.res_c12')::uuid, 'cover_letter') ->> 'error',
  'auth.mfa_required',
  'ketua_rt AAL1 rejected with auth.mfa_required'
);

-- 6. Verify 3 failed audit logs were persisted cleanly despite failures
select tests.clear_auth();
select is(
  (select count(*)::int from public.sensitive_access_logs where resident_id = current_setting('test.res_c12')::uuid and success = false),
  3,
  'failed reveal attempts persisted to sensitive_access_logs'
);

-- 7. RT03 ketua_rt AAL2 reveals plaintext NIK and rate-limits after 30 reveals/hour
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal2');
select is(
  public.reveal_resident_identity(current_setting('test.res_c12')::uuid, 'cover_letter') ->> 'value',
  '3201010101011234',
  'authorized ketua_rt AAL2 reveals plaintext NIK'
);

do $$
declare
  i int;
  v_last jsonb;
begin
  for i in 1..30 loop
    v_last := public.reveal_resident_identity(current_setting('test.res_c12')::uuid, 'data_verification');
  end loop;
  perform set_config('test.rate_err', v_last ->> 'error', true);
end $$;

select is(
  current_setting('test.rate_err'),
  'identity.rate_limited',
  '31st reveal in 1 hour triggers identity.rate_limited'
);

select tests.clear_auth();
select * from finish();
rollback;
