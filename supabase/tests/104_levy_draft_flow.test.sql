begin;
set search_path = public, extensions;
select plan(22);

-- super_admin ...101, ketua_rw ...102, bendahara ...106, warga C-12 ...111 (RT 03); estate kir2.
do $$
declare
  v_other uuid := '00000000-0000-0000-0000-000000000002';
  v_levy uuid;
begin
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.rt3', (select id::text from public.rts where estate_id = '00000000-0000-0000-0000-000000000001' and number = 3), true);
  insert into public.levies (estate_id, name, amount, due_date, status)
  values (v_other, 'Iuran estate lain', 10000, '2031-08-01', 'draft') returning id into v_levy;
  perform set_config('test.levy_other', v_levy::text, true);
end $$;

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');

-- 1. A new levy is a draft: no bills yet
select public.create_levy('Iuran HUT RI 2031', 'Lomba dan konsumsi', 50000, '2031-08-17',
  array[current_setting('test.rt3')::uuid], null) as levy \gset
select is((select status::text from public.levies where id = :'levy'), 'draft', 'a new levy is a draft');
select is((select count(*)::int from public.bills where levy_id = :'levy'), 0, 'and no bill exists before it is published');

-- 2. A draft can be changed
select lives_ok(
  format($$select public.update_levy(%L, 'Iuran HUT RI 2031 (revisi)', 'Lomba, konsumsi, hadiah', 75000, '2031-08-20', null, null)$$, :'levy'),
  'a draft can be changed'
);
select is(
  (select name || '/' || amount || '/' || due_date || '/' || coalesce(cardinality(audience_rt_ids), 0) from public.levies where id = :'levy'),
  'Iuran HUT RI 2031 (revisi)/75000/2031-08-20/0',
  'the new values are saved, an empty target means all RTs'
);
select throws_ok(format($$select public.update_levy(%L, '', null, 75000, '2031-08-20', null, null)$$, :'levy'), 'P0001', 'common.invalid_input', 'a name is required');
select throws_ok(format($$select public.update_levy(%L, 'X', null, 0, '2031-08-20', null, null)$$, :'levy'), 'P0001', 'common.invalid_input', 'the amount must be positive');
select throws_ok(format($$select public.update_levy(%L, 'X', null, 1000, '2031-08-20', null, null)$$, current_setting('test.levy_other')), 'P0001', 'common.not_found', 'another estate''s levy cannot be changed');
select throws_ok(format($$update public.levies set name = 'langsung' where id = %L$$, :'levy'), '42501', null, 'the table can no longer be updated directly (it could publish without bills)');

-- 3. Only the treasurer, with MFA
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(format($$select public.update_levy(%L, 'X', null, 1000, '2031-08-20', null, null)$$, :'levy'), '42501', null, 'ketua_rw cannot change a draft');
select throws_ok(format($$select public.archive_levy(%L)$$, :'levy'), '42501', null, 'ketua_rw cannot discard a draft');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok(format($$select public.update_levy(%L, 'X', null, 1000, '2031-08-20', null, null)$$, :'levy'), '42501', null, 'changing a draft needs aal2');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');

-- 4. Publishing creates the bills and tells the residents
select is(public.publish_levy(:'levy'), 60, 'publishing bills every billable house, since the change made the target all RTs');
select is((select count(*)::int from public.bills where levy_id = :'levy' and amount = 75000 and due_date = '2031-08-20'), 60, 'with the changed amount and due date');
select tests.clear_auth();
select is(
  (select title from public.notifications where user_id = '11111111-1111-1111-1111-111111111111' and data ->> 'levy_id' = :'levy'),
  'Iuran Iuran HUT RI 2031 (revisi) sudah dibuka',
  'the resident is told the levy is open'
);
select is(
  (select body from public.notifications where user_id = '11111111-1111-1111-1111-111111111111' and data ->> 'levy_id' = :'levy'),
  'Tagihan sebesar Rp 75.000 sudah dibuka untuk dibayar. Jatuh tempo 20 Agustus 2031.',
  'with the amount (dots, whatever the server locale) and the due date'
);
select is(
  (select push_requested from public.notifications where user_id = '11111111-1111-1111-1111-111111111111' and data ->> 'levy_id' = :'levy'),
  true,
  'and a push notification is requested'
);

-- 5. A published levy is fixed
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(format($$select public.update_levy(%L, 'X', null, 1000, '2031-08-20', null, null)$$, :'levy'), 'P0001', 'common.invalid_input', 'a published levy cannot be changed');
select throws_ok(format($$select public.archive_levy(%L)$$, :'levy'), 'P0001', 'common.invalid_input', 'a published levy cannot be discarded');
select throws_ok(format($$select public.publish_levy(%L)$$, :'levy'), 'P0001', 'common.invalid_input', 'and cannot be published twice');

-- 6. A draft can be discarded (kept as archived, never deleted) and then not published
select public.create_levy('Iuran batal', null, 10000, '2031-09-01', null, null) as dead \gset
select lives_ok(format($$select public.archive_levy(%L)$$, :'dead'), 'a draft can be discarded');
select is((select status::text from public.levies where id = :'dead'), 'archived', 'it is kept, marked archived');
select throws_ok(format($$select public.publish_levy(%L)$$, :'dead'), 'P0001', 'common.invalid_input', 'a discarded draft cannot be published');

select * from finish();
rollback;
