begin;
set search_path = public, extensions;
select plan(6);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt3 uuid;
  v_unit_d1 uuid;
  v_rt3_head uuid;
  v_applicant uuid;
  v_code text;
begin
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;
  select id into v_unit_d1 from public.units where estate_id = v_estate and rt_id = v_rt3 limit 1;

  v_rt3_head := tests.create_user('onb-rt3@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt3);
  v_applicant := tests.create_user('onb-applicant@kir2.test', null, '{}'::public.app_role[], null, 'Andi Wijaya');

  perform tests.authenticate_as(v_rt3_head, 'aal2');
  v_code := public.generate_unit_invite_code(v_unit_d1);
  perform tests.clear_auth();

  perform tests.authenticate_as(v_applicant, 'aal1');
  perform public.redeem_unit_invite_code(v_code);
  perform tests.clear_auth();

  perform set_config('test.rt3_head', v_rt3_head::text, true);
  perform set_config('test.applicant', v_applicant::text, true);
  perform set_config('test.unit', v_unit_d1::text, true);
end $$;

-- 1. Cannot submit without exactly 1 head resident
select tests.authenticate_as(current_setting('test.applicant')::uuid, 'aal1');
select throws_ok(
  $$ select public.submit_household(
       current_setting('test.unit')::uuid,
       'owner',
       current_date,
       '[{"full_name":"Andi Wijaya","relationship":"child"}]'::jsonb
     ) $$,
  'P0001',
  'household.head_required',
  'submit_household requires head member'
);

-- 2. Valid submit_household creates pending household + encrypts NIK + notifies Ketua RT
select set_config(
  'test.hh',
  public.submit_household(
    current_setting('test.unit')::uuid,
    'owner',
    current_date,
    '[{"full_name":"Andi Wijaya","relationship":"head","gender":"male","nik":"3201010101017777"},{"full_name":"Siti Wijaya","relationship":"wife","gender":"female"}]'::jsonb,
    '3201010101018888'
  )::text,
  true
);

select is(
  (select status::text from public.households where id = current_setting('test.hh')::uuid),
  'pending_verification',
  'submit_household creates pending_verification household'
);

-- 3. Masked NIK & KK stored publicly, encrypted rows exist privately
select tests.clear_auth();
select ok(
  (select kk_number_masked = '3201••••••••8888' from public.households where id = current_setting('test.hh')::uuid)
  and exists (select 1 from private.household_identities where household_id = current_setting('test.hh')::uuid),
  'KK masked on public table and encrypted privately'
);

-- 4. Duplicate submit by same user rejected
select tests.authenticate_as(current_setting('test.applicant')::uuid, 'aal1');
select throws_ok(
  $$ select public.submit_household(
       current_setting('test.unit')::uuid,
       'owner',
       current_date,
       '[{"full_name":"Andi Wijaya","relationship":"head"}]'::jsonb
     ) $$,
  'P0001',
  'household.already_pending',
  'duplicate household submission blocked'
);

-- 5. Ketua RT received notification
select tests.authenticate_as(current_setting('test.rt3_head')::uuid, 'aal1');
select is(
  (select count(*)::int from public.notifications where user_id = auth.uid() and category = 'system'),
  1,
  'ketua_rt notified on household submission'
);

-- 6. Applicant can resubmit when status = rejected
select tests.clear_auth();
update public.households
set status = 'rejected', rejection_reason = 'Mohon lengkapi nama'
where id = current_setting('test.hh')::uuid;

select tests.authenticate_as(current_setting('test.applicant')::uuid, 'aal1');
select public.resubmit_household(
  current_setting('test.hh')::uuid,
  'tenant',
  current_date,
  '[{"full_name":"Andi Wijaya Lengkap","relationship":"head"}]'::jsonb
);
select is(
  (select status::text from public.households where id = current_setting('test.hh')::uuid),
  'pending_verification',
  'resubmit_household restores pending_verification status'
);

select tests.clear_auth();
select * from finish();
rollback;
