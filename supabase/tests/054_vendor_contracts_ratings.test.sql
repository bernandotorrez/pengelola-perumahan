begin;
set search_path = public, extensions;
select plan(22);

insert into public.estates (id, name, slug, short_code)
values ('a5400000-0000-4000-8000-000000000002', 'Estate Kontrak Lain', 'contract-other', 'CTRB');
insert into public.vendors (id, estate_id, name, category)
values ('a5400000-0000-4000-8000-000000000a21', '00000000-0000-0000-0000-000000000001', 'CV Kebersihan Prima', 'cleaning'),
  ('a5400000-0000-4000-8000-000000000a22', 'a5400000-0000-4000-8000-000000000002', 'CV Estate Lain', 'cleaning');
select set_config('test.c_cat', (select id::text from public.cash_categories
  where estate_id = '00000000-0000-0000-0000-000000000001' and code = 'maintenance'), true);

-- Contracts: board reads, only secretary/super admin write.
select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select is((select count(*) from public.vendor_contracts), 0::bigint, 'security cannot read contracts');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select throws_ok($$insert into public.vendor_contracts(estate_id, vendor_id, title, start_date)
  values ('00000000-0000-0000-0000-000000000001', 'a5400000-0000-4000-8000-000000000a21', 'Kontrak bendahara', current_date)$$,
  '42501', null, 'the treasurer cannot write contracts');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select lives_ok($$insert into public.vendor_contracts(id, estate_id, vendor_id, title, value, start_date, end_date)
  values ('a5400000-0000-4000-8000-000000000c01', '00000000-0000-0000-0000-000000000001', 'a5400000-0000-4000-8000-000000000a21',
  'Kebersihan 2026', 12000000, current_date - 300, current_date + 25)$$, 'the secretary adds a contract that ends soon');
select lives_ok($$insert into public.vendor_contracts(id, estate_id, vendor_id, title, start_date, end_date)
  values ('a5400000-0000-4000-8000-000000000c02', '00000000-0000-0000-0000-000000000001', 'a5400000-0000-4000-8000-000000000a21',
  'Kontrak panjang', current_date, current_date + 200)$$, 'a far contract is accepted');
select lives_ok($$insert into public.vendor_contracts(id, estate_id, vendor_id, title, start_date, end_date)
  values ('a5400000-0000-4000-8000-000000000c03', '00000000-0000-0000-0000-000000000001', 'a5400000-0000-4000-8000-000000000a21',
  'Kontrak lama', current_date - 400, current_date - 1)$$, 'an already ended contract is accepted');
select throws_ok($$insert into public.vendor_contracts(estate_id, vendor_id, title, start_date)
  values ('00000000-0000-0000-0000-000000000001', 'a5400000-0000-4000-8000-000000000a22', 'Vendor asing', current_date)$$,
  'P0001', 'common.invalid_input', 'a contract cannot use a vendor of another estate');
select throws_ok($$insert into public.vendor_contracts(estate_id, vendor_id, title, start_date, end_date)
  values ('00000000-0000-0000-0000-000000000001', 'a5400000-0000-4000-8000-000000000a21', 'Tanggal salah', current_date, current_date - 1)$$,
  '23514', null, 'a contract cannot end before it starts');
select tests.clear_auth();

select is(private.run_vendor_contract_reminders(current_date), 1, 'one contract inside the reminder window is reminded');
select is((select count(*) from public.notifications where data->>'contract_id' = 'a5400000-0000-4000-8000-000000000c01'
  and user_id in ('11111111-1111-1111-1111-111111111107', '11111111-1111-1111-1111-111111111102')), 2::bigint,
  'the secretary and the RW head are both notified');
select is(private.run_vendor_contract_reminders(current_date), 0, 'the reminder is sent only once');
select is((select status::text from public.vendor_contracts where id = 'a5400000-0000-4000-8000-000000000c03'), 'expired',
  'an ended contract is marked expired');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select lives_ok($$update public.vendor_contracts set end_date = current_date + 28 where id = 'a5400000-0000-4000-8000-000000000c01'$$,
  'the secretary extends the contract');
select tests.clear_auth();
select is((select reminder_sent_at is null from public.vendor_contracts where id = 'a5400000-0000-4000-8000-000000000c01'), true,
  'extending a contract re-arms its reminder');

-- Ratings need a finished ticket of that vendor.
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select public.create_maintenance_ticket('a5400000-0000-4000-8000-000000000d01', 'Bersih-bersih saluran', null, null, 'medium',
  null, 'a5400000-0000-4000-8000-000000000a21', 500000);
select public.create_maintenance_ticket('a5400000-0000-4000-8000-000000000d02', 'Perbaikan besar', null, null, 'medium',
  null, 'a5400000-0000-4000-8000-000000000a21', 2500000);
select throws_ok($$select public.rate_vendor('a5400000-0000-4000-8000-000000000a21', 'a5400000-0000-4000-8000-000000000d01', 5)$$,
  'P0001', 'vendors.rating_unavailable', 'an open ticket cannot be rated');
select public.update_ticket_status('a5400000-0000-4000-8000-000000000d01', 'in_progress', null);
select public.update_ticket_status('a5400000-0000-4000-8000-000000000d01', 'done', 'Selesai', 500000);
select public.update_ticket_status('a5400000-0000-4000-8000-000000000d02', 'in_progress', null);
select public.update_ticket_status('a5400000-0000-4000-8000-000000000d02', 'done', 'Selesai', 2500000);
select throws_ok($$select public.rate_vendor('a5400000-0000-4000-8000-000000000a21', 'a5400000-0000-4000-8000-000000000d01', 6)$$,
  'P0001', 'vendors.invalid_rating', 'a rating is between 1 and 5');
select throws_ok($$select public.rate_vendor('a5400000-0000-4000-8000-000000000a22', 'a5400000-0000-4000-8000-000000000d01', 4)$$,
  'P0001', 'vendors.rating_unavailable', 'the rated vendor must be the ticket vendor');
select lives_ok($$select public.rate_vendor('a5400000-0000-4000-8000-000000000a21', 'a5400000-0000-4000-8000-000000000d01', 3, 'Kurang rapi')$$,
  'a board member rates the vendor');
select lives_ok($$select public.rate_vendor('a5400000-0000-4000-8000-000000000a21', 'a5400000-0000-4000-8000-000000000d01', 5, 'Sudah dirapikan')$$,
  'rating again replaces the earlier rating');
select tests.clear_auth();
select tests.authenticate_as('11111111-1111-1111-1111-111111111109', 'aal1');
select throws_ok($$select public.rate_vendor('a5400000-0000-4000-8000-000000000a21', 'a5400000-0000-4000-8000-000000000d01', 5)$$,
  '42501', 'common.forbidden', 'security cannot rate vendors');
select tests.clear_auth();

-- History: expenses above the threshold still need RW approval and appear as pending.
select tests.authenticate_as('11111111-1111-1111-1111-111111111106', 'aal2');
select public.record_ticket_expense('a5400000-0000-4000-8000-000000000d01', '00000000-0000-0000-0000-000000000701', current_setting('test.c_cat')::uuid);
select public.record_ticket_expense('a5400000-0000-4000-8000-000000000d02', '00000000-0000-0000-0000-000000000701', current_setting('test.c_cat')::uuid);
select is((select status::text from public.cash_transactions where maintenance_ticket_id = 'a5400000-0000-4000-8000-000000000d02'),
  'pending_approval', 'a large ticket expense still needs approval');
select is((select row(ticket_count, done_count, rating_count, rating_average, total_paid, pending_amount)::text
  from public.get_vendor_overview('a5400000-0000-4000-8000-000000000a21')),
  '(2,2,1,5.00,500000,2500000)', 'the vendor overview aggregates tickets, rating and payments');
select is((select count(*) from public.cash_transactions where vendor_id = 'a5400000-0000-4000-8000-000000000a21'), 2::bigint,
  'the payment history is readable by the board');
select tests.clear_auth();

select * from finish();
rollback;
