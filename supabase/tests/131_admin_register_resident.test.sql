begin;
select extensions.plan(30);

-- Fixture: seeded estate 0001 has RT 1 and RT 3 with units; a second estate checks isolation.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid;
  v_rt3 uuid;
begin
  select id into v_rt1 from public.rts where estate_id = v_estate and number = 1;
  select id into v_rt3 from public.rts where estate_id = v_estate and number = 3;
  perform set_config('test.unit1', (select id::text from public.units where estate_id = v_estate and rt_id = v_rt1 order by label limit 1), true);
  perform set_config('test.unit1b', (select id::text from public.units where estate_id = v_estate and rt_id = v_rt1 order by label offset 1 limit 1), true);
  perform set_config('test.unit3', (select id::text from public.units where estate_id = v_estate and rt_id = v_rt3 order by label limit 1), true);
  perform set_config('test.admin', tests.create_user('reg-admin@kir2.test', v_estate, array['super_admin']::public.app_role[])::text, true);
  perform set_config('test.rt1', tests.create_user('reg-rt1@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt1)::text, true);
  perform set_config('test.sekretaris', tests.create_user('reg-sek@kir2.test', v_estate, array['sekretaris']::public.app_role[])::text, true);
  perform set_config('test.warga', tests.create_user('reg-warga@kir2.test', v_estate)::text, true);
  insert into public.estates (id, name, slug, short_code) values
    ('ad100000-0000-4000-8000-000000000001', 'Other Reg', 'other-reg', 'OTHREG');
  perform set_config('test.outsider', tests.create_user('reg-out@kir2.test', 'ad100000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
end $$;

-- Simulates the Edge Function: creates the auth user carrying the nonce, as the service role would.
create function pg_temp.fake_create_user(p_email text, p_nonce uuid)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new,
    email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token,
    created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('x', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
    jsonb_build_object('full_name', 'Budi Santoso', 'resident_registration_nonce', p_nonce::text),
    '', '', '', '', '', '', '', '', now(), now());
  return v_id;
end $$;

-- 1-4. Authority
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'a@x.id', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit1')),
  '42501', 'common.forbidden', 'a resident cannot register accounts');
select tests.authenticate_as(current_setting('test.sekretaris')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'a@x.id', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit1')),
  '42501', 'common.forbidden', 'sekretaris cannot register accounts');
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'a@x.id', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit3')),
  '42501', 'common.forbidden', 'ketua_rt cannot register for another RT');
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal1');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'a@x.id', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit1')),
  '42501', 'auth.mfa_required', 'registration requires aal2');

-- 5. Estate isolation
select tests.authenticate_as(current_setting('test.outsider')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'a@x.id', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit1')),
  'P0001', 'common.not_found', 'another estate cannot reach the unit');

-- 6-8. Validation
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'a@x.id', 'Budi Santoso', '08123', 'owner')$f$, current_setting('test.unit1')),
  '22023', 'resident.invalid_registration', 'phone must be normalised to 62');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'not-an-email', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit1')),
  '22023', 'resident.invalid_registration', 'email must be valid');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'reg-warga@kir2.test', 'Budi Santoso', '6281234567890', 'owner')$f$, current_setting('test.unit1')),
  '23505', 'resident.email_exists', 'an email that already has an account is refused');

-- 9-17. Happy path as ketua_rt of RT 1
select set_config('test.nonce', public.prepare_resident_registration(current_setting('test.unit1')::uuid,
  'Budi.Warga@kir2.test', 'Budi Santoso', '6281234567890', 'owner')::text, true);
select extensions.ok(current_setting('test.nonce') <> '', 'prepare returns a nonce');

select tests.clear_auth();
select set_config('test.newuser', pg_temp.fake_create_user('budi.warga@kir2.test', current_setting('test.nonce')::uuid)::text, true);

-- a different board member cannot finish somebody else's registration
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.finish_resident_registration(%L, %L)$f$, current_setting('test.nonce'), current_setting('test.newuser')),
  'P0001', 'resident.registration_expired', 'only the registrar can finish the registration');

select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select set_config('test.issued', public.finish_resident_registration(current_setting('test.nonce')::uuid, current_setting('test.newuser')::uuid)::text, true);
select extensions.ok((current_setting('test.issued')::jsonb ->> 'token') ~ '^[A-Za-z0-9_-]{43}$', 'finish returns a 43 character token once');
select tests.clear_auth();
select extensions.is(
  (select h.status::text from public.households h join public.residents r on r.household_id = h.id
    where r.user_id = current_setting('test.newuser')::uuid),
  'verified', 'the household is verified immediately');
select extensions.is(
  (select r.relationship::text from public.residents r where r.user_id = current_setting('test.newuser')::uuid),
  'head', 'the account is the head of household');
select extensions.is(
  (select estate_id from public.profiles where id = current_setting('test.newuser')::uuid),
  '00000000-0000-0000-0000-000000000001'::uuid, 'the profile joins the registrar estate');
select extensions.is(
  (select count(*)::int from private.resident_activations
    where token_hash = current_setting('test.issued')::jsonb ->> 'token'), 0,
  'the plaintext token is not stored');
select extensions.is(
  (select count(*)::int from public.audit_logs where action = 'rpc:register_resident'
    and actor_id = current_setting('test.rt1')::uuid), 1, 'registration is audited');
select extensions.is(
  (select count(*)::int from public.audit_logs where new_data::text like '%' || (current_setting('test.issued')::jsonb ->> 'token') || '%'),
  0, 'no audit row contains the token');

-- 18. The unit now has a household
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select extensions.throws_ok(
  format($f$select public.prepare_resident_registration(%L, 'other@kir2.test', 'Ani Lestari', '6281234567891', 'owner')$f$, current_setting('test.unit1')),
  'P0001', 'resident.unit_has_household', 'a unit with a household cannot be registered again');

-- 19. Pending list
select extensions.is(
  (select count(*)::int from public.list_pending_resident_activations() where user_id = current_setting('test.newuser')::uuid),
  1, 'the registrar sees the pending activation');
select tests.authenticate_as(current_setting('test.outsider')::uuid, 'aal2');
select extensions.is(
  (select count(*)::int from public.list_pending_resident_activations()), 0, 'another estate sees nothing');

-- 21-26. Activation by token (service role)
select tests.clear_auth();
select set_config('test.hash', encode(extensions.digest(current_setting('test.issued')::jsonb ->> 'token', 'sha256'), 'hex'), true);
select extensions.is(public.peek_resident_activation(current_setting('test.hash'), '1.2.3.4') ->> 'status', 'ok', 'a valid token peeks ok');
select extensions.is(public.peek_resident_activation(repeat('a', 64), '1.2.3.4') ->> 'status', 'invalid', 'an unknown token is invalid');
select extensions.is(
  public.consume_resident_activation(current_setting('test.hash'), '2026-12', '1.2.3.4') ->> 'status', 'ok',
  'a valid token is consumed once');
select extensions.is(
  public.consume_resident_activation(current_setting('test.hash'), '2026-12', '1.2.3.4') ->> 'status', 'invalid',
  'a consumed token cannot be reused');
select extensions.isnt(
  (select privacy_consent_at from public.profiles where id = current_setting('test.newuser')::uuid), null,
  'consent is recorded on activation');
select public.release_resident_activation(current_setting('test.hash'));
select extensions.is(public.peek_resident_activation(current_setting('test.hash'), '1.2.3.4') ->> 'status', 'ok',
  'a released token can be used again');

-- 27. Expiry
update private.resident_activations set expires_at = now() - interval '1 second'
  where token_hash = current_setting('test.hash');
select extensions.is(public.consume_resident_activation(current_setting('test.hash'), '2026-12', '1.2.3.4') ->> 'status',
  'invalid', 'an expired token is refused');

-- 28. Re-issue revokes the old link
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select set_config('test.reissued', public.reissue_resident_activation(current_setting('test.newuser')::uuid)::text, true);
select tests.clear_auth();
select extensions.is(
  public.peek_resident_activation(encode(extensions.digest(current_setting('test.reissued')::jsonb ->> 'token', 'sha256'), 'hex')) ->> 'status',
  'ok', 're-issued link is valid');

-- 29. Rate limit and privileges
do $$
declare v_i int;
begin
  for v_i in 1..25 loop
    perform public.peek_resident_activation(repeat('b', 64), '9.9.9.9');
  end loop;
end $$;
select extensions.is(public.peek_resident_activation(repeat('b', 64), '9.9.9.9') ->> 'status', 'rate_limited',
  'activation attempts are rate limited per IP');

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select extensions.throws_ok(
  $$select public.consume_resident_activation(repeat('c', 64), '2026-12', null)$$,
  '42501', null, 'signed-in users cannot call the service-only consume function');
select tests.clear_auth();

select * from extensions.finish();
rollback;
