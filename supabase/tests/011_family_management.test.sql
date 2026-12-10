begin;
set search_path = public, extensions;
select plan(7);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit uuid;
  v_head_u uuid;
  v_spouse_u uuid;
  v_hh uuid;
  v_child_id uuid;
  v_spouse_id uuid;
  v_minor_id uuid;
begin
  select id into v_unit from public.units where estate_id = v_estate and label = 'C-12';
  v_head_u := tests.create_user('fam-head@kir2.test', v_estate);
  v_spouse_u := tests.create_user('fam-spouse@kir2.test', null);
  v_hh := tests.make_resident(v_head_u, v_unit, 'verified', true);

  perform set_config('test.head_u', v_head_u::text, true);
  perform set_config('test.spouse_u', v_spouse_u::text, true);
  perform set_config('test.hh', v_hh::text, true);

  perform tests.authenticate_as(v_head_u, 'aal1');
  v_spouse_id := public.upsert_resident(
    v_hh,
    '{"full_name":"Pasangan Keluarga","relationship":"wife","gender":"female","birth_date":"1992-05-10"}'::jsonb
  );
  v_minor_id := public.upsert_resident(
    v_hh,
    jsonb_build_object(
      'full_name', 'Anak Kecil',
      'relationship', 'child',
      'birth_date', (current_date - interval '10 years')::date
    )
  );
  v_child_id := public.upsert_resident(
    v_hh,
    '{"full_name":"Anak Dewasa","relationship":"child","birth_date":"2005-01-01"}'::jsonb
  );
  perform tests.clear_auth();

  perform set_config('test.spouse_id', v_spouse_id::text, true);
  perform set_config('test.minor_id', v_minor_id::text, true);
  perform set_config('test.child_id', v_child_id::text, true);
end $$;

-- 1. Delegate under 17 rejected
select tests.authenticate_as(current_setting('test.head_u')::uuid, 'aal1');
select throws_ok(
  $$ select public.update_household(
       current_setting('test.hh')::uuid,
       jsonb_build_object('voting_delegate_resident_id', current_setting('test.minor_id'))
     ) $$,
  'P0001',
  'household.delegate_not_adult',
  'voting delegate under 17 rejected'
);

-- 2. Valid adult delegate accepted
select public.update_household(
  current_setting('test.hh')::uuid,
  jsonb_build_object('voting_delegate_resident_id', current_setting('test.spouse_id'))
);
select is(
  (select voting_delegate_resident_id from public.households where id = current_setting('test.hh')::uuid),
  current_setting('test.spouse_id')::uuid,
  'adult spouse set as voting delegate'
);

-- 3. Invite under-13 resident blocked
select throws_ok(
  $$ select public.create_household_invite(current_setting('test.minor_id')::uuid) $$,
  'P0001',
  'invite.minimum_age_13',
  'create_household_invite enforces age >= 13'
);

-- 4. Create household invite for adult spouse and accept as spouse user
select set_config(
  'test.token',
  public.create_household_invite(current_setting('test.spouse_id')::uuid),
  true
);

select tests.authenticate_as(current_setting('test.spouse_u')::uuid, 'aal1');
select public.accept_household_invite(current_setting('test.token'));
-- Refresh claims after invite acceptance
select tests.authenticate_as(current_setting('test.spouse_u')::uuid, 'aal1');
select is(
  (select user_id from public.residents where id = current_setting('test.spouse_id')::uuid),
  current_setting('test.spouse_u')::uuid,
  'accept_household_invite links resident user_id'
);

-- 5. Reusing token fails with invite.used
select throws_ok(
  $$ select public.accept_household_invite(current_setting('test.token')) $$,
  'P0001',
  'invite.used',
  'reusing household invite token throws invite.used'
);

-- 6. Cannot deactivate head resident without Ketua RT change
select tests.authenticate_as(current_setting('test.head_u')::uuid, 'aal1');
select throws_ok(
  $$ select public.deactivate_resident(
       (select head_resident_id from public.households where id = current_setting('test.hh')::uuid),
       current_date
     ) $$,
  'P0001',
  'residents.head_change_requires_rt',
  'head resident cannot self-deactivate'
);

-- 7. Deactivate child succeeds
select public.deactivate_resident(current_setting('test.child_id')::uuid, current_date, 'Pindah kuliah');
select is(
  (select is_active from public.residents where id = current_setting('test.child_id')::uuid),
  false,
  'deactivate_resident marks non-head member inactive'
);

select tests.clear_auth();
select * from finish();
rollback;
