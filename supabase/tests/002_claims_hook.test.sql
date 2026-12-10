begin;
set search_path = public, extensions;
select plan(8);

-- Setup estate, RT, block, unit
insert into public.estates (id, name, slug, short_code)
values ('10000000-0000-0000-0000-000000000001', 'KIR Test', 'kir-hook-test', 'KIRH');
insert into public.rts (id, estate_id, number)
values ('10000000-0000-0000-0000-000000000013', '10000000-0000-0000-0000-000000000001', 3);
insert into public.blocks (id, estate_id, rt_id, code)
values ('10000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000013', 'C');
insert into public.units (id, estate_id, block_id, rt_id, number, label)
values ('10000000-0000-0000-0000-000000000033', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000013', '12', 'C-12');

-- 1. Pending household must NOT grant warga role or occupied_unit_ids
do $$
declare
  v_u1 uuid;
  v_u2 uuid;
  v_hh1 uuid;
  v_claims jsonb;
begin
  v_u1 := tests.create_user('pending-hook@kir2.test', '10000000-0000-0000-0000-000000000001');
  v_hh1 := tests.make_resident(v_u1, '10000000-0000-0000-0000-000000000033', 'pending_verification', true);
  perform set_config('test.u1', v_u1::text, true);
  perform set_config('test.hh1', v_hh1::text, true);

  v_u2 := tests.create_user('rt-bend@kir2.test', '10000000-0000-0000-0000-000000000001', array['ketua_rt','bendahara']::public.app_role[], '10000000-0000-0000-0000-000000000013');
  perform set_config('test.u2', v_u2::text, true);
end $$;

select is(
  (private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u1'), 'claims', '{}'::jsonb)) -> 'claims' -> 'roles'),
  '[]'::jsonb,
  'pending household gives no warga role'
);

select is(
  jsonb_array_length(private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u1'), 'claims', '{}'::jsonb)) -> 'claims' -> 'occupied_unit_ids'),
  0,
  'pending household gives no occupied_unit_ids'
);

-- 2. Verified household grants warga + occupied_unit_ids + is_household_head
update public.households
set status = 'verified', verified_at = now()
where id = current_setting('test.hh1')::uuid;

select ok(
  (private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u1'), 'claims', '{}'::jsonb)) -> 'claims' -> 'roles') ? 'warga',
  'verified household grants warga role'
);

select is(
  (private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u1'), 'claims', '{}'::jsonb)) -> 'claims' -> 'occupied_unit_ids' ->> 0),
  '10000000-0000-0000-0000-000000000033',
  'verified household populates occupied_unit_ids'
);

select is(
  ((private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u1'), 'claims', '{}'::jsonb)) -> 'claims' ->> 'is_household_head')::boolean),
  true,
  'head resident sets is_household_head = true'
);

-- 3. ketua_rt sets rt_scopes
select is(
  (private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u2'), 'claims', '{}'::jsonb)) -> 'claims' -> 'rt_scopes' ->> 0),
  '10000000-0000-0000-0000-000000000013',
  'ketua_rt populates rt_scopes'
);

-- 4. Revoked role disappears from claims and bumps claims_version
update public.user_roles
set revoked_at = now()
where user_id = current_setting('test.u2')::uuid and role = 'bendahara';

select ok(
  not ((private.custom_access_token_hook(jsonb_build_object('user_id', current_setting('test.u2'), 'claims', '{}'::jsonb)) -> 'claims' -> 'roles') ? 'bendahara'),
  'revoked role absent from claims'
);

select ok(
  (select claims_version from public.profiles where id = current_setting('test.u2')::uuid) >= 3,
  'claims_version bumped on role insert and revoke'
);

select * from finish();
rollback;
