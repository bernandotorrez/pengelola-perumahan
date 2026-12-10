begin;
set search_path = public, extensions;
select plan(6);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_admin uuid;
  v_ketua_rt uuid;
  v_sec uuid;
  v_warga uuid;
  v_unit_c12 uuid;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';

  v_admin := tests.create_user('struct-admin@kir2.test', v_estate, array['super_admin']::public.app_role[]);
  v_ketua_rt := tests.create_user('struct-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_sec := tests.create_user('struct-sec@kir2.test', v_estate, array['security']::public.app_role[]);
  v_warga := tests.create_user('struct-warga@kir2.test', v_estate, '{}'::public.app_role[], null, 'Budi Santoso');
  perform tests.make_resident(v_warga, v_unit_c12, 'verified', true);

  perform set_config('test.admin', v_admin::text, true);
  perform set_config('test.rt1', v_ketua_rt::text, true);
  perform set_config('test.sec', v_sec::text, true);
  perform set_config('test.warga', v_warga::text, true);
end $$;

-- 1. super_admin AAL1 cannot run bulk_import_units
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal1');
select throws_ok(
  $$ select public.bulk_import_units('[{"rt_number":4,"block_code":"Z","unit_number":"1"}]'::jsonb) $$,
  '42501',
  'auth.mfa_required',
  'bulk_import_units requires aal2'
);

-- 2. ketua_rt AAL2 cannot run bulk_import_units
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select throws_ok(
  $$ select public.bulk_import_units('[{"rt_number":4,"block_code":"Z","unit_number":"1"}]'::jsonb) $$,
  '42501',
  'common.forbidden',
  'ketua_rt cannot run bulk_import_units'
);

-- 3. super_admin AAL2 can bulk import RT, Block, and Units
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is(
  (public.bulk_import_units(
    '[{"rt_number":4,"block_code":"Z","unit_number":"1","occupancy_status":"vacant","billing_party":"owner","is_billable":true},{"rt_number":4,"block_code":"Z","unit_number":"2"}]'::jsonb
  ) ->> 'units_upserted')::int,
  2,
  'super_admin aal2 bulk_import_units upserts units and parents'
);

-- 4. Security search_units masks resident full_name to first name + initial
select tests.authenticate_as(current_setting('test.sec')::uuid, 'aal1');
select ok(
  exists (
    select 1 from public.search_units('C-12', 5)
    where label = 'C-12' and head_name = 'Budi S.'
  ),
  'security sees masked head_name from search_units'
);

-- 5. Ketua RT 01 search_units does not see RT 03 unit C-12
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select is(
  (select count(*)::int from public.search_units('C-12', 5)),
  0,
  'ketua_rt only searches units within own rt_scopes'
);

-- 6. Plain resident cannot call search_units
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  $$ select * from public.search_units('C-12', 5) $$,
  '42501',
  'common.forbidden',
  'resident cannot call search_units'
);

select tests.clear_auth();
select * from finish();
rollback;
