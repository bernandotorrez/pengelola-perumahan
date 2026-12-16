begin;
set search_path = public, extensions;
select plan(29);

-- super_admin ...101, ketua_rw ...102, bendahara ...106, warga C-12 ...111; estate kir2.
insert into public.estates (id, name, slug, short_code)
values ('97000000-0000-4000-8000-000000000001', 'Estate 97', 'estate-97', 'E97');

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit uuid := (select id from public.units where estate_id = v_estate and label = 'C-12');
  v_pay uuid := gen_random_uuid();
begin
  perform set_config('test.estate', v_estate::text, true);
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.pay', v_pay::text, true);

  insert into public.payments (id, estate_id, unit_id, method, amount, status)
  values (v_pay, v_estate, v_unit, 'cash', 150000, 'approved');
  insert into public.payment_proof_checks (estate_id, payment_id) values (v_estate, v_pay);
end $$;

-- Settings through the RPCs
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(false, 'gemini/gemini-3.1-flash-lite', 'sk-test-abcdefgh1234');
select is(public.get_ai_check_settings() ->> 'key_hint', '1234', 'the settings show only the last four characters of the key');
select is((public.get_ai_check_settings() ->> 'has_key')::boolean, true, 'has_key is true once a key is stored');
select is((public.get_ai_check_settings() ->> 'enabled')::boolean, false, 'the feature stays off until switched on');
select ok(
  position('sk-test-abcdefgh1234' in public.get_ai_check_settings()::text) = 0,
  'the full key is never returned to the client'
);
select tests.clear_auth();

select ok(
  (select count(*) from public.audit_logs where table_name = 'ai_check_settings') >= 1
  and not exists (select 1 from public.audit_logs where table_name = 'ai_check_settings' and new_data::text like '%sk-test-abcdefgh1234%'),
  'changes are audited and the audit log never contains the key'
);
select is(
  private.ai_check_api_key(current_setting('test.estate')::uuid),
  'sk-test-abcdefgh1234',
  'the Vault returns the stored key to trusted server code'
);
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok(
  format($$ select private.ai_check_api_key(%L) $$, current_setting('test.estate')),
  '42501', null, 'a signed-in user cannot read the key'
);

select lives_ok(
  $$ select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', null) $$,
  'the feature can be switched on once a key exists'
);
select is((public.get_ai_check_settings() ->> 'enabled')::boolean, true, 'the switch is stored');
select throws_ok(
  $$ select public.set_ai_check_settings(true, '   ', null) $$,
  'P0001', 'common.invalid_input', 'an empty model is rejected'
);
select throws_ok(
  $$ select public.set_ai_check_settings(true, 'm', 'abc') $$,
  'P0001', 'common.invalid_input', 'a key shorter than 8 characters is rejected'
);

-- Removing the key switches the feature off
select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', '');
select is((public.get_ai_check_settings() ->> 'has_key')::boolean, false, 'an empty key removes the stored key');
select is((public.get_ai_check_settings() ->> 'enabled')::boolean, false, 'removing the key switches the feature off');
select tests.clear_auth();
select is(
  (select count(*)::int from vault.secrets where name = 'sumopod_api_key:' || current_setting('test.estate')),
  0,
  'the secret is gone from the Vault'
);

select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok(
  $$ select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', null) $$,
  'P0001', 'common.invalid_input', 'switching on without a key is rejected'
);
select public.set_ai_check_settings(false, 'gemini/gemini-3.1-flash-lite', 'sk-test-second-5678');
select tests.clear_auth();

-- Authorization
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(
  $$ select public.set_ai_check_settings(false, 'm1', null) $$,
  '42501', 'finance.insufficient_permission', 'bendahara cannot change the AI settings'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(
  $$ select public.get_ai_check_settings() $$,
  '42501', 'finance.insufficient_permission', 'ketua_rw cannot read the AI settings'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal1');
select throws_ok(
  $$ select public.set_ai_check_settings(false, 'm1', null) $$,
  '42501', 'auth.mfa_required', 'MFA is required to change the AI settings'
);
select tests.clear_auth();

-- RLS: settings
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is((select count(*)::int from public.ai_check_settings), 0, 'a resident cannot read the settings table');
select is((select count(*)::int from public.payment_proof_checks), 0, 'a resident cannot read proof checks');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is((select count(*)::int from public.ai_check_settings), 0, 'bendahara cannot read the settings table');
select ok((select count(*) from public.payment_proof_checks) >= 1, 'bendahara reads proof checks');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select ok((select count(*) from public.payment_proof_checks) >= 1, 'ketua_rw reads proof checks');
select tests.clear_auth();

-- Another estate sees none of it
select set_config('test.other', tests.create_user('super97@kir2.test', '97000000-0000-4000-8000-000000000001', array['super_admin']::public.app_role[])::text, true);
select tests.authenticate_as(current_setting('test.other')::uuid, 'aal2');
select is(
  (select count(*)::int from public.ai_check_settings where estate_id = current_setting('test.estate')::uuid)
  + (select count(*)::int from public.payment_proof_checks where estate_id = current_setting('test.estate')::uuid),
  0,
  'another estate sees neither settings nor proof checks'
);
select tests.clear_auth();

-- No direct writes
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok(
  $$ insert into public.ai_check_settings (estate_id, enabled) values ('00000000-0000-0000-0000-000000000001', true) $$,
  '42501', null, 'direct insert into ai_check_settings is denied'
);
select throws_ok(
  $$ update public.payment_proof_checks set status = 'valid' $$,
  '42501', null, 'direct update of proof checks is denied'
);
select throws_ok(
  $$ delete from public.payment_proof_checks $$,
  '42501', null, 'direct delete of proof checks is denied'
);
select tests.clear_auth();
select throws_ok(
  $$ delete from public.payment_proof_checks $$,
  'P0001', 'delete_not_allowed', 'proof checks are never deleted, not even by the owner'
);
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('ai_check_settings', 'payment_proof_checks') and c.relrowsecurity),
  2,
  'both new tables have RLS enabled'
);

select * from finish();
rollback;
