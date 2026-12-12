begin;
set search_path = public, extensions;
select plan(18);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_a1 uuid; v_a2 uuid; v_blk uuid; v_rt uuid;
  v_old uuid; v_recent uuid; v_hh_old uuid; v_hh_recent uuid;
begin
  select id, block_id, rt_id into v_a1, v_blk, v_rt from public.units where estate_id = v_estate and label = 'A-1';
  select id into v_a2 from public.units where estate_id = v_estate and label = 'A-2';
  v_old := tests.create_user('retention.old@kir2.test', v_estate, '{}', null, 'Warga Pindah Lama');
  v_recent := tests.create_user('retention.recent@kir2.test', v_estate, '{}', null, 'Warga Pindah Baru');
  v_hh_old := tests.make_resident(v_old, v_a1);
  v_hh_recent := tests.make_resident(v_recent, v_a2);

  update public.residents set phone = '6281200000010', nickname = 'Lama', religion = 'Islam', occupation = 'Guru',
    nik_masked = '3201********0010', birth_date = '1985-07-20', is_active = false, left_at = current_date - 400
    where user_id = v_old;
  update public.households set status = 'moved_out', move_out_date = current_date - 400, kk_number_masked = '3201********1111'
    where id = v_hh_old;
  insert into private.resident_identities (resident_id, nik_enc, nik_hash, is_active)
    select id, '\xdeadbeef', 'hash-retention-old', false from public.residents where user_id = v_old;
  insert into private.household_identities (household_id, kk_enc, kk_hash, is_active) values (v_hh_old, '\xbeef', 'kk-retention-old', false);

  update public.residents set phone = '6281200000011', nik_masked = '3201********0011', birth_date = '1990-02-02',
    is_active = false, left_at = current_date - 90 where user_id = v_recent;
  update public.households set status = 'moved_out', move_out_date = current_date - 90 where id = v_hh_recent;
  insert into private.resident_identities (resident_id, nik_enc, nik_hash, is_active)
    select id, '\xdeadbeef', 'hash-retention-recent', false from public.residents where user_id = v_recent;

  insert into public.notifications (estate_id, user_id, category, title, body, created_at) values
    (v_estate, v_old, 'system', 'Notif Tujuh Bulan', 'x', now() - interval '7 months'),
    (v_estate, v_old, 'system', 'Notif Satu Bulan', 'x', now() - interval '1 month');
  insert into private.idempotency_keys (key, user_id, rpc, created_at) values
    (gen_random_uuid(), v_old, 'test', now() - interval '2 days'), (gen_random_uuid(), v_old, 'test', now());

  insert into public.panic_events (id, estate_id, unit_id, block_id, rt_id, triggered_by, lat, lng, accuracy_m,
    triggered_at, cancel_window_ends_at, status, resolved_at, resolution_note) values
    ('ded00000-0000-4000-8000-000000000a01', v_estate, v_a1, v_blk, v_rt, v_old, -6.2, 106.8, 10,
      now() - interval '37 months', now() - interval '37 months' + interval '10 seconds', 'resolved', now() - interval '37 months', 'Selesai'),
    ('ded00000-0000-4000-8000-000000000a02', v_estate, v_a1, v_blk, v_rt, v_old, -6.2, 106.8, 10,
      now() - interval '2 months', now() - interval '2 months' + interval '10 seconds', 'resolved', now() - interval '2 months', 'Selesai');
end $$;

select is(private.anonymize_moved_out_residents(now()), 1, 'only the resident who left more than 12 months ago is anonymised');
select ok((select phone is null and nik_masked is null and religion is null and occupation is null and nickname is null
    and birth_date = '1985-01-01' and full_name = 'Warga Pindah Lama'
  from public.residents where full_name = 'Warga Pindah Lama'), 'contact data is dropped, birth date reduced to the year, name kept');
select is((select count(*)::integer from private.resident_identities where nik_hash = 'hash-retention-old'), 0, 'old encrypted NIK is removed');
select is((select count(*)::integer from private.household_identities where kk_hash = 'kk-retention-old'), 0, 'old encrypted KK of a moved-out household is removed');
select is((select kk_number_masked from public.households h join public.units u on u.id = h.unit_id where u.label = 'A-1' and h.status = 'moved_out' limit 1), null, 'masked KK of an old moved-out household is cleared');
select ok((select phone = '6281200000011' and nik_masked is not null and birth_date = '1990-02-02'
  from public.residents where full_name = 'Warga Pindah Baru'), 'recently moved-out residents keep their data');
select is((select count(*)::integer from private.resident_identities where nik_hash = 'hash-retention-recent'), 1, 'recent encrypted NIK is kept');
select is(private.anonymize_moved_out_residents(now()), 0, 'a second run is a no-op');

select is(private.scrub_old_panic_locations(now()), 1, 'only the old panic location is scrubbed');
select ok((select lat is null and lng is null and accuracy_m is null and status = 'resolved'
  from public.panic_events where id = 'ded00000-0000-4000-8000-000000000a01'), 'old panic event stays as history without coordinates');
select ok((select lat is not null from public.panic_events where id = 'ded00000-0000-4000-8000-000000000a02'), 'recent panic coordinates are kept');

select cmp_ok(private.cleanup_notifications(now()), '>=', 2, 'cleanup removes old notifications and expired idempotency keys');
select is((select count(*)::integer from public.notifications where title = 'Notif Tujuh Bulan'), 0, 'notifications older than 6 months are deleted');
select is((select count(*)::integer from public.notifications where title = 'Notif Satu Bulan'), 1, 'recent notifications are kept');
select is((select count(*)::integer from private.idempotency_keys where rpc = 'test'), 1, 'idempotency keys older than 24 hours are deleted');

select lives_ok($$ select private.run_data_retention(now()) $$, 'the wrapper job runs');
select ok(exists (select 1 from public.job_runs where job_name = 'data_retention' and status = 'success' and finished_at is not null),
  'the data_retention run is logged in job_runs');
select ok(exists (select 1 from public.job_runs where job_name = 'cleanup_notifications' and status = 'success'),
  'the cleanup_notifications run is logged in job_runs');

select * from finish();
rollback;
