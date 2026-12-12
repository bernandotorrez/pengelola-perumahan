begin;
set search_path = public, extensions;
select plan(14);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_a1 uuid; v_a2 uuid;
  v_u1 uuid; v_u2 uuid;
  v_pay1 uuid := gen_random_uuid();
  v_pay2 uuid := gen_random_uuid();
begin
  select id into v_a1 from public.units where estate_id = v_estate and label = 'A-1';
  select id into v_a2 from public.units where estate_id = v_estate and label = 'A-2';
  v_u1 := tests.create_user('export1@kir2.test', v_estate, '{}', null, 'Pengekspor Satu');
  v_u2 := tests.create_user('export2@kir2.test', v_estate, '{}', null, 'Tetangga Dua');
  perform tests.make_resident(v_u1, v_a1);
  perform tests.make_resident(v_u2, v_a2);
  update public.profiles set phone = '6281200000001', privacy_consent_version = '2026-12-v1',
    privacy_consent_at = now() where id = v_u1;
  update public.residents set phone = '6281200000001' where user_id = v_u1;

  insert into private.resident_identities (resident_id, nik_enc, nik_hash)
  select id, '\xdeadbeef', 'hash-export-1' from public.residents where user_id = v_u1;

  insert into public.bills (estate_id, unit_id, bill_type, period, amount, due_date, status) values
    (v_estate, v_a1, 'ipl', '2026-11-01', 150000, '2026-11-10', 'paid'),
    (v_estate, v_a2, 'ipl', '2026-11-01', 175000, '2026-11-10', 'unpaid');
  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, proof_paths, status) values
    (v_pay1, v_estate, v_a1, v_u1, 'transfer', 150000, array['est/unit/pay/a.jpg'], 'pending'),
    (v_pay2, v_estate, v_a2, v_u2, 'transfer', 175000, array['est/unit/pay/b.jpg'], 'pending');
  insert into public.reports (estate_id, reporter_id, category, title, description) values
    (v_estate, v_u1, 'other', 'Laporan Satu Uji', 'Lampu jalan mati'),
    (v_estate, v_u2, 'other', 'Laporan Tetangga Rahasia', 'Isi laporan tetangga');
  insert into public.notifications (estate_id, user_id, category, title, body) values
    (v_estate, v_u1, 'system', 'Notifikasi Satu Uji', 'Isi satu'),
    (v_estate, v_u2, 'system', 'Notifikasi Tetangga Rahasia', 'Isi dua');
  insert into public.visitor_passes (estate_id, unit_id, host_id, visitor_name, valid_from, valid_until, token_hash)
  values (v_estate, v_a1, v_u1, 'Tamu Satu Uji', now(), now() + interval '1 day', 'token-hash-export-secret');
  insert into public.device_tokens (user_id, estate_id, token, platform)
  values (v_u1, v_estate, 'fcm-token-export-secret-0000000001', 'web');

  perform set_config('test.u1', v_u1::text, true);
end $$;

select tests.authenticate_as(current_setting('test.u1')::uuid);
create temp table export_result as select public.export_my_data() as doc;
grant select on export_result to authenticated;

select is((select doc #>> '{profile,full_name}' from export_result), 'Pengekspor Satu', 'export contains own profile');
select is((select doc #>> '{account,email}' from export_result), 'export1@kir2.test', 'export contains the login email');
select is((select jsonb_array_length(doc -> 'residents') from export_result), 1, 'export contains own resident row');
select is((select doc #>> '{consent_history,0,privacy_policy_version}' from export_result), '2026-12-v1', 'export contains consent history');
select is((select jsonb_array_length(doc -> 'bills') from export_result), 1, 'export contains only bills of own unit');
select is((select jsonb_array_length(doc -> 'payments') from export_result), 1, 'export contains only own payments');
select is((select jsonb_array_length(doc -> 'reports') from export_result), 1, 'export contains only own reports');
select is((select jsonb_array_length(doc -> 'notifications') from export_result), 1, 'export contains only own notifications');
select is((select jsonb_array_length(doc -> 'visitor_passes') from export_result), 1, 'export contains own visitor passes');
select ok((select doc::text from export_result) !~ 'Tetangga|175000|A-2', 'export never contains another resident''s data');
select ok((select doc::text from export_result) !~ 'nik_enc|nik_hash|kk_enc|kk_hash|deadbeef|hash-export-1|token-hash-export-secret|fcm-token-export-secret',
  'export never contains NIK/KK material, pass token hashes or push tokens');
select ok((select doc ? 'poll_participation' and not doc ? 'poll_ballots' from export_result), 'poll participation is exported without ballots');

select tests.clear_auth();
select is((select count(*)::integer from public.audit_logs where action = 'account.export'
  and actor_id = current_setting('test.u1')::uuid), 1, 'the export is recorded in the audit log');

select tests.clear_auth();
select tests.authenticate_as('00000000-0000-0000-0000-00000000dead');
select throws_ok($$ select public.export_my_data() $$, 'P0001', 'common.not_found',
  'a user without a profile gets a clean error');

select * from finish();
rollback;
