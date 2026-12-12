begin;
set search_path = public, extensions;
select plan(29);

insert into public.estates (id, name, slug, short_code)
values
  ('a5400000-0000-4000-8000-000000000001', 'Estate Uji A', 'asset-loan-a', 'ASLA'),
  ('a5400000-0000-4000-8000-000000000002', 'Estate Uji B', 'asset-loan-b', 'ASLB');
insert into public.rts (id, estate_id, number)
values ('a5400000-0000-4000-8000-000000000003', 'a5400000-0000-4000-8000-000000000001', 1);
insert into public.blocks (id, estate_id, rt_id, code)
values ('a5400000-0000-4000-8000-000000000004', 'a5400000-0000-4000-8000-000000000001', 'a5400000-0000-4000-8000-000000000003', 'A');
insert into public.units (id, estate_id, rt_id, block_id, number, label)
values
  ('a5400000-0000-4000-8000-000000000005', 'a5400000-0000-4000-8000-000000000001', 'a5400000-0000-4000-8000-000000000003', 'a5400000-0000-4000-8000-000000000004', '1', 'A-1'),
  ('a5400000-0000-4000-8000-000000000008', 'a5400000-0000-4000-8000-000000000001', 'a5400000-0000-4000-8000-000000000003', 'a5400000-0000-4000-8000-000000000004', '2', 'A-2');

select set_config('test.loan_borrower', tests.create_user(
  'loan-borrower@kir2.test', 'a5400000-0000-4000-8000-000000000001')::text, true);
select tests.make_resident(current_setting('test.loan_borrower')::uuid, 'a5400000-0000-4000-8000-000000000005');
select set_config('test.loan_neighbor', tests.create_user(
  'loan-neighbor@kir2.test', 'a5400000-0000-4000-8000-000000000001')::text, true);
select tests.make_resident(current_setting('test.loan_neighbor')::uuid, 'a5400000-0000-4000-8000-000000000008');
select set_config('test.loan_secretary', tests.create_user(
  'loan-secretary@kir2.test', 'a5400000-0000-4000-8000-000000000001', '{sekretaris}')::text, true);
select set_config('test.loan_pending_user', tests.create_user(
  'loan-pending@kir2.test', 'a5400000-0000-4000-8000-000000000001')::text, true);

insert into public.assets (id, estate_id, name, kind, total_quantity, requires_approval, max_days, rental_fee, pic_user_id)
values
  ('a5400000-0000-4000-8000-000000000006', 'a5400000-0000-4000-8000-000000000001', 'Kursi Uji', 'item', 50, true, 3, 50000, current_setting('test.loan_neighbor')::uuid),
  ('a5400000-0000-4000-8000-000000000007', 'a5400000-0000-4000-8000-000000000001', 'Balai Uji', 'space', 1, false, 1, 60000, null),
  ('a5400000-0000-4000-8000-000000000009', 'a5400000-0000-4000-8000-000000000002', 'Aset Estate Lain', 'item', 1, false, 1, 0, null);

select ok(not has_table_privilege('anon', 'public.asset_loans', 'select'), 'anon cannot read loans');
select ok(not has_table_privilege('authenticated', 'public.asset_loans', 'insert'), 'loan writes go through the RPC');
select tests.authenticate_as(current_setting('test.loan_pending_user')::uuid, 'aal1');
select throws_ok(
  $$select public.request_asset_loan('a5400000-0000-4000-8000-000000000006', 1, now() + interval '1 day', now() + interval '2 days', 'Uji')$$,
  '42501', null, 'an unverified applicant cannot borrow assets');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.loan_borrower')::uuid, 'aal1');
select throws_ok(
  $$select public.request_asset_loan('a5400000-0000-4000-8000-000000000009', 1, now() + interval '1 day', now() + interval '2 days', 'Uji')$$,
  'P0001', 'common.not_found', 'resident cannot borrow an asset from another estate');
select throws_ok(
  $$select public.request_asset_loan('a5400000-0000-4000-8000-000000000007', 1, now() + interval '1 day', now() + interval '3 days', 'Uji')$$,
  'P0001', 'asset.max_days_exceeded', 'request cannot exceed the permitted duration');
select set_config('test.loan_first', public.request_asset_loan(
  'a5400000-0000-4000-8000-000000000006', 40, now() + interval '1 day', now() + interval '2 days', 'Rapat warga')::text, true);
select is((select status::text from public.asset_loans where id = current_setting('test.loan_first')::uuid), 'requested', 'request enters approval queue');
select is((select count(*)::int from public.bills where asset_loan_id = current_setting('test.loan_first')::uuid), 0, 'pending requests create no bills');
select set_config('test.loan_auto', public.request_asset_loan(
  'a5400000-0000-4000-8000-000000000007', 1, now() + interval '1 day', now() + interval '2 days', 'Rapat warga')::text, true);
select is((select status::text from public.asset_loans where id = current_setting('test.loan_auto')::uuid), 'approved', 'automatic approval reserves the asset');
select is((select amount from public.bills where asset_loan_id = current_setting('test.loan_auto')::uuid), 60000::bigint, 'automatic approval adds one rental bill');
select lives_ok($$select public.cancel_asset_loan(current_setting('test.loan_auto')::uuid)$$, 'borrower can cancel an approved loan before it starts');
select is((select status::text from public.bills where asset_loan_id = current_setting('test.loan_auto')::uuid), 'cancelled', 'cancelling the loan cancels the unpaid bill');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.loan_neighbor')::uuid, 'aal1');
select is((select count(*)::int from public.asset_loans where id = current_setting('test.loan_first')::uuid), 0, 'neighbor cannot read another borrower loan in the table');
select set_config('test.loan_competing', public.request_asset_loan(
  'a5400000-0000-4000-8000-000000000006', 20, now() + interval '1 day', now() + interval '2 days', 'Pertemuan')::text, true);
select throws_ok(
  $$select public.decide_asset_loan(current_setting('test.loan_first')::uuid, 'approve')$$,
  '42501', null, 'an assigned PIC needs MFA to approve');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.loan_secretary')::uuid, 'aal2');
select lives_ok(
  $$select public.decide_asset_loan(current_setting('test.loan_first')::uuid, 'approve')$$,
  'secretary can approve a pending loan');
select is((select count(*)::int from public.asset_loans where id = current_setting('test.loan_first')::uuid), 1, 'board can read other loans from their estate');
select throws_ok(
  $$select public.decide_asset_loan(current_setting('test.loan_competing')::uuid, 'approve')$$,
  'P0001', 'asset.unavailable', 'two overlapping pending requests cannot both be approved above capacity');
select lives_ok(
  $$select public.decide_asset_loan(current_setting('test.loan_competing')::uuid, 'reject', 'Jumlah tidak cukup')$$,
  'secretary can reject a pending loan with a reason');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.loan_neighbor')::uuid, 'aal2');
select is(
  (select array_agg(quantity_used) from public.get_asset_availability(
    'a5400000-0000-4000-8000-000000000006', now(), now() + interval '7 days')),
  array[40], 'resident calendar exposes booked quantity only'
);
select throws_ok(
  $$select public.request_asset_loan('a5400000-0000-4000-8000-000000000006', 20, now() + interval '1 day', now() + interval '2 days', 'Uji')$$,
  'P0001', 'asset.unavailable', 'a 20-chair request is rejected while 40 of 50 chairs are reserved'
);
select lives_ok(
  $$select public.request_asset_loan('a5400000-0000-4000-8000-000000000006', 20, now() + interval '2 days', now() + interval '3 days', 'Batas rentang uji')$$,
  'adjacent reservations are allowed'
);
select is((select count(*)::int from public.list_assigned_asset_loans() where id = current_setting('test.loan_first')::uuid), 1, 'assigned PIC has a scoped queue');
select throws_ok(
  $$select public.handover_asset(current_setting('test.loan_first')::uuid, 'good', '{}')$$,
  'P0001', 'common.invalid_input', 'handover requires photo evidence'
);
select tests.clear_auth();

insert into storage.objects (bucket_id, name)
values (
  'media',
  'a5400000-0000-4000-8000-000000000001/asset-loans/' || current_setting('test.loan_first') || '/a5400000-0000-4000-8000-000000000010.jpg'
);

select tests.authenticate_as(current_setting('test.loan_neighbor')::uuid, 'aal2');
select lives_ok($$select public.handover_asset(current_setting('test.loan_first')::uuid, 'good', array[
  'a5400000-0000-4000-8000-000000000001/asset-loans/' || current_setting('test.loan_first') || '/a5400000-0000-4000-8000-000000000010.jpg'
])$$, 'assigned PIC records handover with condition and photo');
select tests.clear_auth();
update public.asset_loans set start_at = now() - interval '2 days', end_at = now() - interval '1 day'
  where id = current_setting('test.loan_first')::uuid;
select is(private.mark_asset_loans_overdue(), 1, 'overdue job marks unreturned loans');
select is(private.mark_asset_loans_overdue(), 0, 're-running the job does not duplicate overdue notifications');
select is((select count(*)::int from public.notifications
  where data ->> 'loan_id' = current_setting('test.loan_first') and data ->> 'status' = 'overdue'
    and user_id = current_setting('test.loan_borrower')::uuid), 1, 'overdue job notifies the borrower');

select tests.authenticate_as(current_setting('test.loan_secretary')::uuid, 'aal2');
select lives_ok($$select public.return_asset(current_setting('test.loan_first')::uuid, 'fair', array[
  'a5400000-0000-4000-8000-000000000001/asset-loans/' || current_setting('test.loan_first') || '/a5400000-0000-4000-8000-000000000010.jpg'
])$$, 'secretary can record an overdue return');
select is((select status::text from public.asset_loans where id = current_setting('test.loan_first')::uuid), 'returned', 'return completes the loan');
select tests.clear_auth();

select is((select amount from public.bills where asset_loan_id = current_setting('test.loan_first')::uuid), 50000::bigint, 'rental applies once per approved loan regardless of quantity');
select * from finish();
rollback;
