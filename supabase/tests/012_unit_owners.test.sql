begin;
set search_path = public, extensions;
select plan(4);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
  v_unit_c12 uuid;
  v_rt1_head uuid;
  v_rt3_head uuid;
  v_landlord uuid;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';

  v_rt1_head := tests.create_user('own-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_rt3_head := tests.create_user('own-rt3@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt3);
  v_landlord := tests.create_user('own-landlord@kir2.test', v_estate);

  perform set_config('test.rt1_head', v_rt1_head::text, true);
  perform set_config('test.rt3_head', v_rt3_head::text, true);
  perform set_config('test.landlord', v_landlord::text, true);
  perform set_config('test.unit', v_unit_c12::text, true);
end $$;

-- 1. Cross-RT ketua_rt blocked
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select throws_ok(
  $$ select public.upsert_unit_owner(current_setting('test.unit')::uuid, 'Pak Pemilik') $$,
  '42501',
  'common.forbidden',
  'cross-RT ketua_rt cannot update unit owner'
);

-- 2. RT03 ketua_rt AAL1 blocked
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal1');
select throws_ok(
  $$ select public.upsert_unit_owner(current_setting('test.unit')::uuid, 'Pak Pemilik') $$,
  '42501',
  'auth.mfa_required',
  'upsert_unit_owner requires aal2'
);

-- 3. RT03 ketua_rt AAL2 assigns landlord & tenant billing_party
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal2');
select ok(
  public.upsert_unit_owner(
    current_setting('test.unit')::uuid,
    'Pak Pemilik Rumah',
    '6281111222333',
    'pemilik@kir2.test',
    current_setting('test.landlord')::uuid,
    'tenant'
  ) is not null,
  'upsert_unit_owner succeeds for RT03 ketua_rt AAL2'
);

-- 4. Landlord JWT claims now include owned_unit_ids and unit billing_party updated
select ok(
  ((tests.build_claims(current_setting('test.landlord')::uuid) -> 'owned_unit_ids') ? current_setting('test.unit'))
  and (select billing_party::text = 'tenant' from public.units where id = current_setting('test.unit')::uuid),
  'landlord acquires owned_unit_ids claim and billing_party updated'
);

select tests.clear_auth();
select * from finish();
rollback;
