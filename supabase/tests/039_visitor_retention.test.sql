begin;
set search_path = public, extensions;
select plan(10);

insert into public.visitor_passes (id, estate_id, unit_id, host_id, visitor_name, visitor_phone,
  vehicle_plate, purpose, valid_from, valid_until, token_hash)
select 'ded00000-0000-4000-8000-000000000004', estate_id, id, '11111111-1111-1111-1111-111111111111',
  'Pemegang Kartu Lama', '08000000001', 'B 0001 TEST', 'Kunjungan sintetis',
  now() - interval '13 months 1 day', now() - interval '13 months',
  encode(extensions.digest('visitor_retention_test_pass', 'sha256'), 'hex')
from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12';

insert into public.visitor_logs (id, estate_id, unit_id, rt_id, visitor_name, visitor_phone,
  vehicle_plate, visitor_type, purpose, photo_path, status, notes, created_at)
select v.id, u.estate_id, u.id, u.rt_id, v.visitor_name, '08000000001', 'B 0001 TEST', 'guest',
  'Kunjungan sintetis', v.photo_path, 'checked_out', 'Catatan sintetis', v.created_at
from public.units u cross join (values
  ('ded00000-0000-4000-8000-000000000001'::uuid, 'Tamu Lama',
    '00000000-0000-0000-0000-000000000001/2024-10/ded00000-0000-4000-8000-000000000003.jpg',
    now() - interval '13 months'),
  ('ded00000-0000-4000-8000-000000000002'::uuid, 'Tamu Baru', null, now() - interval '3 weeks')
) v(id, visitor_name, photo_path, created_at)
where u.estate_id = '00000000-0000-0000-0000-000000000001' and u.label = 'C-12';

insert into public.notifications (estate_id, user_id, category, title, body, created_at)
values
  ('00000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111',
    'visitor','Notifikasi Tamu Lama Uji','Nama tamu sintetis',now() - interval '7 months'),
  ('00000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111',
    'visitor','Notifikasi Tamu Baru Uji','Nama tamu sintetis',now() - interval '1 month');

select is(private.anonymize_visitor_logs(now()), 1, 'The retention job anonymizes one expired log');
select ok(exists (
  select 1 from public.visitor_logs
  where id = 'ded00000-0000-4000-8000-000000000001' and visitor_name is null and visitor_phone is null
    and vehicle_plate is null and photo_path is null and notes is null and purpose is null and anonymized_at is not null
), 'Expired logs keep their status and lose their personal data');
select is((select visitor_name from public.visitor_logs where id = 'ded00000-0000-4000-8000-000000000002'),
  'Tamu Baru', 'Recent visits keep their personal data');
select ok(exists (
  select 1 from public.visitor_passes
  where id = 'ded00000-0000-4000-8000-000000000004' and visitor_name = 'Tamu' and visitor_phone is null
    and vehicle_plate is null and purpose is null and status = 'expired'
), 'Old passes lose personal data and can no longer be used');
select is((select count(*)::integer from private.retired_visitor_photos
  where estate_id = '00000000-0000-0000-0000-000000000001'
    and object_path like '%/ded00000-0000-4000-8000-000000000003.jpg'),
  1, 'The expired physical photo is queued for Storage deletion');
select is(private.anonymize_visitor_logs(now()), 0, 'A retry skips previously anonymized visits');
select is((select count(*)::integer from public.notifications where title = 'Notifikasi Tamu Lama Uji'),
  0, 'Expired visitor notifications are removed');
select is((select count(*)::integer from public.notifications where title = 'Notifikasi Tamu Baru Uji'),
  1, 'Recent visitor notifications remain visible');
select ok(not has_function_privilege('authenticated', 'public.list_retired_visitor_photos()', 'execute'),
  'Only the service role can read the Storage deletion queue');
select ok(not has_function_privilege('authenticated', 'public.finish_retired_visitor_photos(text[])', 'execute'),
  'An authenticated user cannot acknowledge deletion');
select * from finish();
rollback;
