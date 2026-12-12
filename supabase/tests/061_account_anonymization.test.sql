begin;
set search_path = public, extensions;
select plan(23);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_a1 uuid; v_a2 uuid;
  v_u1 uuid; v_u2 uuid; v_hh1 uuid; v_hh2 uuid;
begin
  select id into v_a1 from public.units where estate_id = v_estate and label = 'A-1';
  select id into v_a2 from public.units where estate_id = v_estate and label = 'A-2';
  v_u1 := tests.create_user('anon1@kir2.test', v_estate, '{}', null, 'Calon Hapus Akun');
  v_u2 := tests.create_user('anon2@kir2.test', v_estate, '{}', null, 'Tetangga Tetap');
  v_hh1 := tests.make_resident(v_u1, v_a1);
  v_hh2 := tests.make_resident(v_u2, v_a2);

  update public.profiles set phone = '6281200000001', avatar_path = 'x/avatar.jpg' where id = v_u1;
  update public.residents set phone = '6281200000001', birth_date = '1980-05-05', religion = 'Islam',
    occupation = 'Guru', nik_masked = '3201********0001' where user_id = v_u1;
  update public.households set kk_number_masked = '3201********9999' where id = v_hh1;
  insert into private.resident_identities (resident_id, nik_enc, nik_hash)
    select id, '\xdeadbeef', 'hash-anon-u1' from public.residents where user_id = v_u1;
  insert into private.household_identities (household_id, kk_enc, kk_hash) values (v_hh1, '\xbeef', 'kk-hash-anon-u1');
  update public.residents set phone = '6281200000002', nik_masked = '3201********0002' where user_id = v_u2;

  insert into public.bills (estate_id, unit_id, bill_type, period, amount, due_date, status)
    values (v_estate, v_a1, 'ipl', '2026-11-01', 150000, '2026-11-10', 'unpaid');
  insert into public.payments (estate_id, unit_id, submitted_by, method, amount, proof_paths, status)
    values (v_estate, v_a1, v_u1, 'transfer', 150000, array['est/unit/pay/a.jpg'], 'pending');
  insert into public.device_tokens (user_id, estate_id, token, platform)
    values (v_u1, v_estate, 'fcm-token-anon-0000000000001', 'web'), (v_u2, v_estate, 'fcm-token-anon-0000000000002', 'web');
  insert into public.notification_preferences (user_id, category, push_enabled) values (v_u1, 'event', false);
  insert into public.notifications (estate_id, user_id, category, title, body)
    values (v_estate, v_u1, 'system', 'Notif Hapus', 'x'), (v_estate, v_u2, 'system', 'Notif Tetap', 'x');
  insert into public.visitor_passes (estate_id, unit_id, host_id, visitor_name, valid_from, valid_until, token_hash)
    values (v_estate, v_a1, v_u1, 'Tamu', now(), now() + interval '1 day', 'anon-pass-hash');
  insert into public.reports (estate_id, reporter_id, category, title, description)
    values (v_estate, v_u1, 'other', 'Laporan Lama', 'Isi');
  insert into public.user_roles (estate_id, user_id, role) values (v_estate, v_u1, 'sekretaris');

  perform set_config('test.u1', v_u1::text, true);
  perform set_config('test.u2', v_u2::text, true);
  perform set_config('test.hh1', v_hh1::text, true);
end $$;

select is(public.anonymize_user_account(current_setting('test.u1')::uuid) ->> 'residents', '1', 'anonymization reports the changed resident');

select is((select full_name from public.profiles where id = current_setting('test.u1')::uuid), 'Pengguna dihapus', 'profile name is anonymised');
select ok((select phone is null and avatar_path is null and anonymized_at is not null
  from public.profiles where id = current_setting('test.u1')::uuid), 'profile phone and avatar are cleared and anonymized_at is set');
select ok((select not is_active and full_name = 'Pengguna dihapus' and phone is null and birth_date is null
    and religion is null and occupation is null and nik_masked is null
  from public.residents where user_id = current_setting('test.u1')::uuid), 'own resident row is deactivated and stripped');
select is((select count(*)::integer from private.resident_identities where nik_hash = 'hash-anon-u1'), 0, 'encrypted NIK is removed');
select ok((select status = 'moved_out' and kk_number_masked is null from public.households
  where id = current_setting('test.hh1')::uuid), 'an emptied household is closed and loses its masked KK');
select is((select count(*)::integer from private.household_identities where kk_hash = 'kk-hash-anon-u1'), 0, 'encrypted KK of an emptied household is removed');
select is((select count(*)::integer from public.device_tokens where user_id = current_setting('test.u1')::uuid), 0, 'device tokens are removed');
select is((select count(*)::integer from public.notification_preferences where user_id = current_setting('test.u1')::uuid), 0, 'notification preferences are removed');
select is((select count(*)::integer from public.notifications where user_id = current_setting('test.u1')::uuid), 0, 'notifications are removed');
select is((select status::text from public.visitor_passes where token_hash = 'anon-pass-hash'), 'cancelled', 'active visitor passes of the deleted host are cancelled');
select is((select count(*)::integer from public.user_roles where user_id = current_setting('test.u1')::uuid and revoked_at is null), 0, 'all roles are revoked');

-- Financial and report history stays intact.
select is((select count(*)::integer from public.payments where submitted_by = current_setting('test.u1')::uuid and status = 'pending'), 1, 'payment history is untouched');
select is((select count(*)::integer from public.bills b join public.units u on u.id = b.unit_id where u.label = 'A-1' and b.period = '2026-11-01'), 1, 'bills are untouched');
select is((select count(*)::integer from public.reports where reporter_id = current_setting('test.u1')::uuid), 1, 'report history is untouched');
select is((select count(*)::integer from public.audit_logs where action = 'account.anonymize' and record_id = current_setting('test.u1')::uuid), 1, 'anonymization is audited');

-- Neighbours are unaffected.
select is((select full_name from public.profiles where id = current_setting('test.u2')::uuid), 'Tetangga Tetap', 'another profile is untouched');
select is((select nik_masked from public.residents where user_id = current_setting('test.u2')::uuid), '3201********0002', 'another resident is untouched');
select is((select count(*)::integer from public.device_tokens where user_id = current_setting('test.u2')::uuid), 1, 'another user''s device tokens are untouched');

select lives_ok($$ select public.anonymize_user_account(current_setting('test.u1')::uuid) $$, 'anonymization is idempotent');

-- Sole super_admin is blocked.
update public.user_roles set revoked_at = now() where role = 'super_admin' and revoked_at is null;
select tests.create_user('onlyadmin@kir2.test', '00000000-0000-0000-0000-000000000001', '{super_admin}', null, 'Admin Tunggal');
select throws_ok(
  $$ select public.anonymize_user_account((select id from auth.users where email = 'onlyadmin@kir2.test')) $$,
  'P0001', 'roles.last_super_admin', 'the last super_admin cannot delete the account');
select tests.create_user('otheradmin@kir2.test', '00000000-0000-0000-0000-000000000001', '{super_admin}', null, 'Admin Kedua');
select lives_ok(
  $$ select public.anonymize_user_account((select id from auth.users where email = 'onlyadmin@kir2.test')) $$,
  'a super_admin can delete the account once another one exists');

select ok(not has_function_privilege('authenticated', 'public.anonymize_user_account(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.anonymize_user_account(uuid)', 'execute'),
  'only the service role can anonymize accounts');

select * from finish();
rollback;
