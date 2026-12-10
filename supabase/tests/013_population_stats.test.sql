begin;
set search_path = public, extensions;
select plan(5);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
  v_rt1_head uuid;
  v_admin uuid;
  v_warga uuid;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;

  v_rt1_head := tests.create_user('stats-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1);
  v_admin := tests.create_user('stats-admin@kir2.test', v_estate, array['super_admin']::public.app_role[]);
  v_warga := '11111111-1111-1111-1111-111111111111';

  perform set_config('test.rt1', v_rt1::text, true);
  perform set_config('test.rt3', v_rt3::text, true);
  perform set_config('test.rt1_head', v_rt1_head::text, true);
  perform set_config('test.admin', v_admin::text, true);
  perform set_config('test.warga', v_warga::text, true);
end $$;

-- 1. Super admin sees all 60 seeded units
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select is(
  (public.get_population_stats() ->> 'total_units')::int,
  60,
  'super_admin sees aggregate count across all 60 units'
);

-- 2. Ketua RT01 automatically scoped to RT01 units (20 units)
select tests.authenticate_as(current_setting('test.rt1_head')::uuid, 'aal2');
select is(
  (public.get_population_stats() ->> 'total_units')::int,
  20,
  'ketua_rt01 scoped to 20 units in RT01'
);

-- 3. Ketua RT01 cannot request RT03 stats
select throws_ok(
  $$ select public.get_population_stats(current_setting('test.rt3')::uuid) $$,
  '42501',
  'common.forbidden',
  'ketua_rt cannot filter another RT in get_population_stats'
);

-- 4. Resident cannot filter by RT
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  $$ select public.get_population_stats(current_setting('test.rt1')::uuid) $$,
  '42501',
  'common.forbidden',
  'resident cannot filter by RT'
);

-- 5. Resident without filter gets estate aggregate
select is(
  (public.get_population_stats() ->> 'total_units')::int,
  60,
  'resident gets estate-wide aggregate without PII'
);

select tests.clear_auth();
select * from finish();
rollback;
