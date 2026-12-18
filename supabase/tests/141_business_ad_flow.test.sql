begin;
set search_path = public, extensions;
select plan(54);

-- kir2: owner = warga C-12 ...111 (business Kue Sari); neighbor = verified resident of C-1; applicant = no verified house;
-- secretary = moderator (also owns a business, to test self review); treasurer = ...106.
select set_config('test.estate', '00000000-0000-0000-0000-000000000001', true);
select set_config('test.today', ((now() at time zone 'Asia/Jakarta')::date)::text, true);
select set_config('test.c12', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
select set_config('test.c1', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'), true);
select set_config('test.owner', '11111111-1111-1111-1111-111111111111', true);
select set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
select set_config('test.neighbor', tests.create_user('flow-neighbor@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select tests.make_resident(current_setting('test.neighbor')::uuid, current_setting('test.c1')::uuid);
select set_config('test.applicant', tests.create_user('flow-applicant@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select set_config('test.secretary', tests.create_user('flow-secretary@kir2.test', '00000000-0000-0000-0000-000000000001', '{sekretaris}')::text, true);

update public.estate_settings
set ad_enabled = true, ad_price_per_day = 5000, ad_push_price = 25000, ad_min_days = 1, ad_max_days = 14,
    ad_max_concurrent = 2, ad_payment_due_days = 3
where estate_id = current_setting('test.estate')::uuid;

select set_config('test.logo', '00000000-0000-0000-0000-000000000001/umkm/141b0000-0000-4000-8000-000000000001/141e0000-0000-4000-8000-000000000001.jpg', true);
insert into storage.objects (bucket_id, name, owner_id) values ('media', current_setting('test.logo'), '11111111-1111-1111-1111-111111111111');
insert into public.businesses (id, estate_id, owner_id, unit_id, name, category, whatsapp, status, logo_path) values
  ('141b0000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   current_setting('test.c12')::uuid, 'Kue Sari', 'snacks_cakes', '6281200000001', 'active', current_setting('test.logo')),
  ('141b0000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', current_setting('test.secretary')::uuid,
   current_setting('test.c1')::uuid, 'Servis Bu Ani', 'services', '6281200000002', 'active', null);

-- 1. Quote
select tests.authenticate_as(current_setting('test.owner')::uuid);
select is((select (public.get_ad_quote(7, true) ->> 'total')), '60000', 'the quote follows the worked example: 7 x 5.000 + 25.000');
select is((select (public.get_ad_quote(7, false) ->> 'total')), '35000', 'without push the quote is 35.000');

-- 2. Saving a draft
select lives_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000001', '141b0000-0000-4000-8000-000000000001',
  'Bolu pandan diskon', 'Pesan hari ini, antar gratis satu blok.', null, (current_setting('test.today')::date + 2), 7, true) $$,
  'the owner saves a draft');
select is((select status || '/' || price_per_day || '/' || push_price || '/' || coalesce(total_amount::text, 'null')
  from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'),
  'draft/5000/25000/null', 'the draft carries today''s rates as a quote; nothing is locked yet');
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000009', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date + 2), 15, false) $$, 'P0001', 'ads.days_out_of_range', 'more days than the maximum');
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000009', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date + 2), 0, false) $$, 'P0001', 'ads.days_out_of_range', 'zero days');
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000009', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date - 1), 3, false) $$, 'P0001', 'ads.start_in_past', 'a start date in the past');
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000009', '141b0000-0000-4000-8000-000000000001',
  't', 'b', 'somewhere/else.jpg', (current_setting('test.today')::date + 2), 3, false) $$, 'P0001', 'ads.invalid_image', 'an image that is not the business''s own');
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000009', '141b0000-0000-4000-8000-000000000001',
  '  ', 'b', null, (current_setting('test.today')::date + 2), 3, false) $$, 'P0001', 'common.invalid_input', 'a blank title');
select lives_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000001', '141b0000-0000-4000-8000-000000000001',
  'Bolu pandan diskon', 'Pesan hari ini, antar gratis satu blok.', current_setting('test.logo'), (current_setting('test.today')::date + 2), 7, true) $$,
  'the same draft can be edited, with the business logo as the picture');
select tests.clear_auth();

update public.estate_settings set ad_push_price = 0 where estate_id = current_setting('test.estate')::uuid;
select tests.authenticate_as(current_setting('test.owner')::uuid);
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000001', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date + 2), 3, true) $$, 'P0001', 'ads.push_unavailable', 'push cannot be ordered when the estate does not sell it');
select tests.clear_auth();
update public.estate_settings set ad_push_price = 25000, ad_enabled = false where estate_id = current_setting('test.estate')::uuid;
select tests.authenticate_as(current_setting('test.owner')::uuid);
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000001', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date + 2), 3, false) $$, 'P0001', 'ads.disabled', 'nothing can be saved while advertising is off');
select tests.clear_auth();
update public.estate_settings set ad_enabled = true where estate_id = current_setting('test.estate')::uuid;

select tests.authenticate_as(current_setting('test.neighbor')::uuid);
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000008', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date + 2), 3, false) $$, '42501', 'common.forbidden', 'a neighbor cannot advertise someone else''s business');
select throws_ok($$ select public.submit_business_ad('141c0000-0000-4000-8000-000000000001') $$, '42501', 'common.forbidden', 'nor submit their ad');
select tests.clear_auth();

-- 3. Submitting
select tests.authenticate_as(current_setting('test.owner')::uuid);
select lives_ok($$ select public.submit_business_ad('141c0000-0000-4000-8000-000000000001') $$, 'the owner submits the ad');
select tests.clear_auth();
select is((select status from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'), 'pending_review', 'it waits for review');
select cmp_ok((select count(*)::int from public.notifications where user_id = current_setting('test.secretary')::uuid and category = 'umkm_ad'),
  '>=', 1, 'the moderators are told');
select tests.authenticate_as(current_setting('test.owner')::uuid);
select throws_ok($$ select public.submit_business_ad('141c0000-0000-4000-8000-000000000001') $$, 'P0001', 'ads.invalid_status', 'it cannot be submitted twice');
select throws_ok($$ select public.save_business_ad('141c0000-0000-4000-8000-000000000001', '141b0000-0000-4000-8000-000000000001',
  't', 'b', null, (current_setting('test.today')::date + 2), 3, false) $$, 'P0001', 'ads.invalid_status', 'nor edited while it is in review');
select tests.clear_auth();

-- 4. Moderation
select tests.authenticate_as(current_setting('test.neighbor')::uuid);
select throws_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000001', true) $$, '42501', null, 'a resident cannot moderate');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal1');
select throws_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000001', true) $$, '42501', null, 'a moderator needs MFA');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select throws_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000001', false, ' ') $$, 'P0001', 'ads.rejection_required', 'a rejection needs a reason');
select lives_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000001', false, 'Gambar kurang jelas') $$, 'the moderator rejects with a reason');
select tests.clear_auth();
select is((select status || '/' || rejection_reason from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'),
  'rejected/Gambar kurang jelas', 'the owner can read why');
select cmp_ok((select count(*)::int from public.notifications where user_id = current_setting('test.owner')::uuid and title like 'Iklan ditolak%'),
  '>=', 1, 'and is told');

select tests.authenticate_as(current_setting('test.owner')::uuid);
select public.save_business_ad('141c0000-0000-4000-8000-000000000001', '141b0000-0000-4000-8000-000000000001',
  'Bolu pandan diskon', 'Pesan hari ini, antar gratis satu blok.', current_setting('test.logo'), (current_setting('test.today')::date + 2), 7, true);
select is((select status || '/' || coalesce(rejection_reason, 'none') from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'),
  'draft/none', 'editing a rejected ad makes it a draft again');
select public.submit_business_ad('141c0000-0000-4000-8000-000000000001');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select lives_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000001', true) $$, 'the moderator approves the resubmitted ad');
select tests.clear_auth();
select is((select status || '/' || total_amount || '/' || starts_on || '/' || ends_on from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'),
  'awaiting_payment/60000/' || (current_setting('test.today')::date + 2) || '/' || (current_setting('test.today')::date + 8),
  'the price is locked at 60.000 and the requested days are held');
select is((select b.bill_type::text || '/' || b.amount || '/' || b.unit_id::text || '/' || b.due_date || '/' || (a.bill_id = b.id)::text
  from public.business_ads a join public.bills b on b.ad_id = a.id and b.status <> 'cancelled'
  where a.id = '141c0000-0000-4000-8000-000000000001'),
  'umkm_ad/60000/' || current_setting('test.c12') || '/' || (current_setting('test.today')::date + 3) || '/true',
  'one bill for the house of the business, due after the payment window');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select throws_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000001', true) $$, 'P0001', 'ads.invalid_status', 'an ad is moderated once');
select tests.clear_auth();

update public.estate_settings set ad_price_per_day = 9999 where estate_id = current_setting('test.estate')::uuid;
select is((select a.total_amount::text || '/' || b.amount from public.business_ads a join public.bills b on b.id = a.bill_id
  where a.id = '141c0000-0000-4000-8000-000000000001'), '60000/60000', 'a later price change does not touch an approved ad');
update public.estate_settings set ad_price_per_day = 5000 where estate_id = current_setting('test.estate')::uuid;

-- A moderator never decides on their own ad
insert into public.business_ads (id, estate_id, business_id, owner_id, title, body, requested_start, days, price_per_day, push_price, status)
values ('141c0000-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000001', '141b0000-0000-4000-8000-000000000002',
  current_setting('test.secretary')::uuid, 'Servis AC', 'Servis AC murah.', current_setting('test.today')::date + 2, 2, 5000, 25000, 'pending_review');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select throws_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000004', true) $$, 'P0001', 'ads.self_review_forbidden', 'a moderator cannot approve their own ad');
select tests.clear_auth();

-- 5. Slots: two at a time. The first ad already holds one for its days.
insert into public.business_ads (id, estate_id, business_id, owner_id, title, body, requested_start, days, price_per_day, push_price, status) values
  ('141c0000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', '141b0000-0000-4000-8000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Brownies', 'Brownies panggang.', current_setting('test.today')::date + 2, 7, 5000, 25000, 'pending_review'),
  ('141c0000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000001', '141b0000-0000-4000-8000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Kue lapis', 'Kue lapis legit.', current_setting('test.today')::date + 2, 7, 5000, 25000, 'pending_review');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select lives_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000002', true) $$, 'the second ad takes the second slot');
select throws_ok($$ select public.moderate_business_ad('141c0000-0000-4000-8000-000000000003', true) $$, 'P0001', 'ads.no_slot', 'the third finds no free slot');
select tests.authenticate_as(current_setting('test.owner')::uuid);
select is((select (public.get_ad_availability(current_setting('test.today')::date + 2, 3) -> 0) ->> 'used') || '/' ||
          (select (public.get_ad_availability(current_setting('test.today')::date + 2, 3) -> 0) ->> 'max'),
  '2/2', 'availability shows both slots taken');
select lives_ok($$ select public.cancel_business_ad('141c0000-0000-4000-8000-000000000003') $$, 'the owner withdraws an ad that is in review');
select tests.clear_auth();

-- 6. Paying: cash at the treasurer
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select lives_ok($$ select public.record_cash_payment(current_setting('test.c12')::uuid,
  array[(select bill_id from public.business_ads where id = '141c0000-0000-4000-8000-000000000001')], 60000,
  '00000000-0000-0000-0000-000000000702'::uuid, 'iklan') $$, 'the treasurer books the cash payment');
select tests.clear_auth();
select is((select status from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'), 'scheduled', 'a paid ad waits for its start date');
select is((select count(*)::int from public.cash_transactions t join public.cash_categories c on c.id = t.category_id
  join public.payment_allocations pa on pa.payment_id = t.payment_id
  where pa.bill_id = (select bill_id from public.business_ads where id = '141c0000-0000-4000-8000-000000000001')
    and c.code = 'umkm_ad' and t.amount = 60000 and t.direction = 'in' and t.status = 'posted'),
  1, 'the income is booked under Iklan UMKM');
select is((select count(*)::int from public.receipts r join public.payment_allocations pa on pa.payment_id = r.payment_id
  where pa.bill_id = (select bill_id from public.business_ads where id = '141c0000-0000-4000-8000-000000000001')),
  1, 'and a receipt is issued');
select cmp_ok((select count(*)::int from public.notifications where user_id = current_setting('test.owner')::uuid and title like 'Iklan terjadwal%'),
  '>=', 1, 'the owner is told when it will run');

-- 7. Paying late (transfer, verified by the treasurer): the paid days are kept. This ad has no push: 7 x 5.000 = 35.000.
update public.business_ads set starts_on = current_setting('test.today')::date - 3, ends_on = current_setting('test.today')::date + 3
where id = '141c0000-0000-4000-8000-000000000002';
insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, transfer_date, proof_paths, cash_account_id, status)
values ('141f0000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid,
  '11111111-1111-1111-1111-111111111111', 'transfer', 35000, current_setting('test.today')::date, array['e/u/p/1.jpg'],
  '00000000-0000-0000-0000-000000000701', 'pending');
insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
values ('00000000-0000-0000-0000-000000000001', '141f0000-0000-4000-8000-000000000001',
  (select bill_id from public.business_ads where id = '141c0000-0000-4000-8000-000000000002'), 35000);
update public.bills set status = 'pending_verification' where id = (select bill_id from public.business_ads where id = '141c0000-0000-4000-8000-000000000002');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select ok((public.approve_payment('141f0000-0000-4000-8000-000000000001')).id is not null, 'the treasurer approves the transfer');
select tests.clear_auth();
select is((select status || '/' || starts_on || '/' || ends_on from public.business_ads where id = '141c0000-0000-4000-8000-000000000002'),
  'active/' || current_setting('test.today') || '/' || (current_setting('test.today')::date + 6),
  'it starts today and still runs the 7 paid days');
select is((select count(*)::int from public.cash_transactions t join public.cash_categories c on c.id = t.category_id
  where t.payment_id = '141f0000-0000-4000-8000-000000000001' and c.code = 'umkm_ad' and t.amount = 35000),
  1, 'the transfer is booked under Iklan UMKM as well');

-- 8. Who sees what is on the dashboard
select tests.authenticate_as(current_setting('test.neighbor')::uuid);
select is((select string_agg(title, ',' order by title) from public.list_active_ads()), 'Brownies', 'residents see the ad that is live today, not the scheduled one');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.applicant')::uuid);
select is((select count(*)::int from public.list_active_ads()), 0, 'an account without a verified house sees none');
select tests.clear_auth();
update public.businesses set status = 'inactive' where id = '141b0000-0000-4000-8000-000000000001';
select tests.authenticate_as(current_setting('test.neighbor')::uuid);
select is((select count(*)::int from public.list_active_ads()), 0, 'an ad is hidden while its business is not listed');
select tests.clear_auth();
update public.businesses set status = 'active' where id = '141b0000-0000-4000-8000-000000000001';

-- 9. Undoing a payment, withdrawing, and the deposit
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is((select public.void_receipt((select r.id from public.receipts r join public.payment_allocations pa on pa.payment_id = r.payment_id
  where pa.bill_id = (select bill_id from public.business_ads where id = '141c0000-0000-4000-8000-000000000001')), 'salah catat')),
  'voided', 'the treasurer voids the first receipt');
select tests.clear_auth();
select is((select status from public.business_ads where id = '141c0000-0000-4000-8000-000000000001'), 'cancelled', 'voiding the receipt stops the ad');

select tests.authenticate_as(current_setting('test.owner')::uuid);
select throws_ok($$ select public.cancel_business_ad('141c0000-0000-4000-8000-000000000002') $$, 'P0001', 'ads.invalid_status',
  'a paid ad that is running cannot be withdrawn (refunds are handled by the treasurer)');
select tests.clear_auth();

insert into public.business_ads (id, estate_id, business_id, owner_id, title, body, requested_start, days, price_per_day, push_price, total_amount, status, starts_on, ends_on)
values ('141c0000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000001', '141b0000-0000-4000-8000-000000000001',
  '11111111-1111-1111-1111-111111111111', 'Es teh', 'Es teh manis.', current_setting('test.today')::date + 30, 4, 5000, 25000, 20000,
  'awaiting_payment', current_setting('test.today')::date + 30, current_setting('test.today')::date + 33);
insert into public.bills (id, estate_id, unit_id, bill_type, ad_id, description, amount, due_date)
values ('141d0000-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid, 'umkm_ad',
  '141c0000-0000-4000-8000-000000000005', 'Iklan Kue Sari (4 hari)', 20000, current_setting('test.today')::date + 3);
update public.business_ads set bill_id = '141d0000-0000-4000-8000-000000000005' where id = '141c0000-0000-4000-8000-000000000005';

insert into public.unit_credits (estate_id, unit_id, amount, note) values ('00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid, 100000, 'deposit uji');
select public.apply_unit_credits(current_setting('test.c12')::uuid);
select is((select status::text from public.bills where id = '141d0000-0000-4000-8000-000000000005'), 'unpaid',
  'the house deposit never pays an ad bill by itself');

select throws_ok($$ update public.bills set status = 'waived' where id = '141d0000-0000-4000-8000-000000000005' $$,
  'P0001', 'ads.bill_not_waivable', 'an ad bill cannot be waived');
select tests.authenticate_as(current_setting('test.owner')::uuid);
select lives_ok($$ select public.cancel_business_ad('141c0000-0000-4000-8000-000000000005') $$, 'the owner withdraws an ad that is awaiting payment');
select tests.clear_auth();
select is((select a.status || '/' || b.status::text from public.business_ads a join public.bills b on b.id = a.bill_id
  where a.id = '141c0000-0000-4000-8000-000000000005'), 'cancelled/cancelled', 'and its bill is cancelled, not deleted');

select * from finish();
rollback;
