begin;
set search_path = public, extensions;
select plan(54);

-- owner = warga C-12 ...111; neighbor = a verified resident of C-1; applicant = account without a verified house;
-- secretary = moderator (needs MFA); treasurer = ...106; ketua_rw = ...102. A second estate gets its own treasurer.
select set_config('test.estate', '00000000-0000-0000-0000-000000000001', true);
select set_config('test.c12', (select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
select set_config('test.c1', (select id::text from public.units
  where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-1'), true);
select set_config('test.owner', '11111111-1111-1111-1111-111111111111', true);
select set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
select set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
select set_config('test.neighbor', tests.create_user('ad-neighbor@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select tests.make_resident(current_setting('test.neighbor')::uuid, current_setting('test.c1')::uuid);
select set_config('test.applicant', tests.create_user('ad-applicant@kir2.test', '00000000-0000-0000-0000-000000000001')::text, true);
select set_config('test.secretary', tests.create_user('ad-secretary@kir2.test', '00000000-0000-0000-0000-000000000001', '{sekretaris}')::text, true);
insert into public.estates (id, name, slug, short_code) values ('140a0000-0000-4000-8000-000000000001', 'Estate Iklan', 'estate-iklan', 'EIKL');
insert into public.estate_settings (estate_id) values ('140a0000-0000-4000-8000-000000000001') on conflict (estate_id) do nothing;
select set_config('test.other_bend', tests.create_user('ad-other-bend@estate.test', '140a0000-0000-4000-8000-000000000001', '{bendahara}')::text, true);

insert into public.businesses (id, estate_id, owner_id, unit_id, name, category, whatsapp, status) values
  ('140b0000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
   current_setting('test.c12')::uuid, 'Kue Sari', 'snacks_cakes', '6281200000001', 'active');

-- 1. Bill type and settings defaults
select ok(exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
  where t.typname = 'bill_type' and e.enumlabel = 'umkm_ad'), 'umkm_ad is a bill type');
select is(
  (select ad_enabled::text || '/' || ad_price_per_day || '/' || ad_push_price || '/' || ad_min_days || '/' || ad_max_days
     || '/' || ad_max_concurrent || '/' || ad_payment_due_days
   from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  'false/0/0/1/30/5/3', 'advertising is off by default, so existing estates behave as before');

-- 2. Table shape (rows are inserted as the owner of the table, so only the constraints are under test)
select is((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.business_ads'::regclass),
  true, 'row level security is enabled and forced');

insert into public.business_ads (id, estate_id, business_id, owner_id, title, body, requested_start, days, with_push,
  price_per_day, push_price, total_amount, status)
values ('140c0000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001',
  '11111111-1111-1111-1111-111111111111', 'Bolu pandan diskon', 'Pesan hari ini, antar gratis satu blok.', '2031-05-01', 7, true,
  5000, 25000, 60000, 'awaiting_payment');
select is((select total_amount::text from public.business_ads where id = '140c0000-0000-4000-8000-000000000001'),
  '60000', 'the worked example: 7 days x 5.000 + 25.000 push = 60.000');

select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', '  ', 'x', '2031-05-01', 1) $$,
  '23514', null, 'a blank title is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', repeat('a', 61), 'x', '2031-05-01', 1) $$,
  '23514', null, 'a title of 61 characters is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', repeat('a', 141), '2031-05-01', 1) $$,
  '23514', null, 'a body of 141 characters is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 0) $$,
  '23514', null, 'zero days is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 366) $$,
  '23514', null, 'more than 365 days is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, price_per_day)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 1, -1) $$,
  '23514', null, 'a negative price is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, status)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 1, 'weird') $$,
  '23514', null, 'an unknown status is refused');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, status)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 1, 'rejected') $$,
  '23514', null, 'a rejected ad needs a reason');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, status)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 1, 'awaiting_payment') $$,
  '23514', null, 'an ad awaiting payment must have its price locked');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, price_per_day, total_amount, status)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 2, 5000, 9999, 'awaiting_payment') $$,
  '23514', null, 'the locked total must equal days x price (+ push)');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, starts_on, ends_on)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 2, '2031-05-05', '2031-05-04') $$,
  '23514', null, 'an ad cannot end before it starts');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, starts_on)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 2, '2031-05-05') $$,
  '23514', null, 'start and end dates come as a pair');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days, status, total_amount)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 1, 'active', 0) $$,
  '23514', null, 'a live ad must have its dates');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('140a0000-0000-4000-8000-000000000001', '140b0000-0000-4000-8000-000000000001', '11111111-1111-1111-1111-111111111111', 't', 'b', '2031-05-01', 1) $$,
  '23503', null, 'an ad cannot point at a business of another estate');
select throws_ok($$ delete from public.business_ads where id = '140c0000-0000-4000-8000-000000000001' $$,
  'P0001', 'delete_not_allowed', 'ads are never deleted');
select cmp_ok((select count(*)::int from public.audit_logs where table_name = 'business_ads' and action = 'insert'),
  '>=', 1, 'ad inserts are audited');

-- 3. The bill that charges an ad
select throws_ok($$ insert into public.bills (estate_id, unit_id, bill_type, description, amount, due_date)
  values ('00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid, 'umkm_ad', 'Iklan', 60000, '2031-05-04') $$,
  '23514', null, 'an ad bill must name its ad');
select lives_ok($$ insert into public.bills (id, estate_id, unit_id, bill_type, ad_id, description, amount, due_date)
  values ('140d0000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid,
    'umkm_ad', '140c0000-0000-4000-8000-000000000001', 'Iklan Kue Sari (7 hari)', 60000, '2031-05-04') $$,
  'the ad is charged with one bill');
select throws_ok($$ insert into public.bills (estate_id, unit_id, bill_type, ad_id, description, amount, due_date)
  values ('00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid,
    'umkm_ad', '140c0000-0000-4000-8000-000000000001', 'Iklan Kue Sari lagi', 60000, '2031-05-04') $$,
  '23505', null, 'but only one live bill per ad');
update public.bills set status = 'cancelled', cancelled_reason = 'tes' where id = '140d0000-0000-4000-8000-000000000001';
select lives_ok($$ insert into public.bills (estate_id, unit_id, bill_type, ad_id, description, amount, due_date)
  values ('00000000-0000-0000-0000-000000000001', current_setting('test.c12')::uuid,
    'umkm_ad', '140c0000-0000-4000-8000-000000000001', 'Iklan Kue Sari lagi', 60000, '2031-05-04') $$,
  'a cancelled bill can be replaced');

-- 4. Visibility: a draft, and an active ad of an active business
insert into public.business_ads (id, estate_id, business_id, owner_id, title, body, requested_start, days, status, total_amount, starts_on, ends_on)
values
  ('140c0000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Brownies', 'Brownies panggang.', '2031-05-01', 3, 'draft', null, null, null),
  ('140c0000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'Kue lapis', 'Kue lapis legit.', '2031-05-01', 3, 'active', 0, '2031-05-01', '2031-05-03');

select tests.authenticate_as(current_setting('test.owner')::uuid);
select is((select count(*)::int from public.business_ads where business_id = '140b0000-0000-4000-8000-000000000001'),
  3, 'the owner sees every ad of the business');
select throws_ok($$ insert into public.business_ads (estate_id, business_id, owner_id, title, body, requested_start, days)
  values ('00000000-0000-0000-0000-000000000001', '140b0000-0000-4000-8000-000000000001', auth.uid(), 't', 'b', '2031-05-01', 1) $$,
  '42501', null, 'the owner cannot write an ad directly (the functions do)');
select throws_ok($$ update public.business_ads set status = 'active' where id = '140c0000-0000-4000-8000-000000000002' $$,
  '42501', null, 'nor change one');

select tests.authenticate_as(current_setting('test.neighbor')::uuid);
select is((select title from public.business_ads where business_id = '140b0000-0000-4000-8000-000000000001'),
  'Kue lapis', 'a resident sees only the live ad');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.applicant')::uuid);
select is((select count(*)::int from public.business_ads), 0, 'an account without a verified house sees no ads');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select is((select count(*)::int from public.business_ads), 3, 'a moderator with MFA sees all ads');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal1');
select is((select count(*)::int from public.business_ads), 0, 'and none without MFA');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.bend')::uuid);
select is((select count(*)::int from public.business_ads), 3, 'the treasurer sees all ads for the books');
select tests.authenticate_as(current_setting('test.other_bend')::uuid);
select is((select count(*)::int from public.business_ads), 0, 'the treasurer of another estate sees none');
select tests.clear_auth();

update public.businesses set status = 'inactive' where id = '140b0000-0000-4000-8000-000000000001';
select tests.authenticate_as(current_setting('test.neighbor')::uuid);
select is((select count(*)::int from public.business_ads), 0, 'an ad disappears with its business');
select tests.clear_auth();
update public.businesses set status = 'active' where id = '140b0000-0000-4000-8000-000000000001';

-- 5. Pricing settings
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.update_ad_settings('{"ad_price_per_day": 5000, "ad_push_price": 25000, "ad_enabled": true, "ad_max_days": 14, "ad_max_concurrent": 3, "ad_payment_due_days": 2}'::jsonb);
select is(
  (select ad_enabled::text || '/' || ad_price_per_day || '/' || ad_push_price || '/' || ad_min_days || '/' || ad_max_days
     || '/' || ad_max_concurrent || '/' || ad_payment_due_days
   from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  'true/5000/25000/1/14/3/2', 'the treasurer sets the prices and limits');
select public.update_ad_settings('{"ad_push_price": 0}'::jsonb);
select is((select ad_price_per_day || '/' || ad_push_price from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  '5000/0', 'a patch changes only the keys it names (push price 0 = push not offered)');
select throws_ok($$ select public.update_ad_settings('{"ad_price_per_day": -1}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a negative price is refused');
select throws_ok($$ select public.update_ad_settings('{"ad_price_per_day": 1.5}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a fractional price is refused (rupiah only)');
select throws_ok($$ select public.update_ad_settings('{"ad_price_per_day": "abc"}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a non-numeric price is refused');
select throws_ok($$ select public.update_ad_settings('{"ad_enabled": "yes"}'::jsonb) $$, 'P0001', 'common.invalid_input', 'the switch must be a boolean');
select throws_ok($$ select public.update_ad_settings('{"ad_max_concurrent": 0}'::jsonb) $$, 'P0001', 'common.invalid_input', 'at least one slot');
select throws_ok($$ select public.update_ad_settings('{"ad_max_concurrent": 51}'::jsonb) $$, 'P0001', 'common.invalid_input', 'at most fifty slots');
select throws_ok($$ select public.update_ad_settings('{"ad_payment_due_days": 0}'::jsonb) $$, 'P0001', 'common.invalid_input', 'at least one day to pay');
select throws_ok($$ select public.update_ad_settings('{"ad_min_days": 20}'::jsonb) $$, 'P0001', 'ads.days_range_invalid', 'the minimum may not pass the maximum (final values are compared)');
select throws_ok($$ select public.update_ad_settings('{"ad_max_days": 366}'::jsonb) $$, 'P0001', 'common.invalid_input', 'a campaign cannot exceed 365 days');
select throws_ok($$ select public.update_ad_settings('{"ad_price_per_day": 0}'::jsonb) $$, 'P0001', 'ads.price_required', 'a price of 0 cannot stay switched on');
select lives_ok($$ select public.update_ad_settings('{"ad_enabled": false, "ad_price_per_day": 0}'::jsonb) $$, 'but it can be zero once advertising is switched off');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok($$ select public.update_ad_settings('{"ad_enabled": false}'::jsonb) $$, '42501', 'finance.insufficient_permission', 'only treasurer or system admin set prices');
select tests.authenticate_as(current_setting('test.secretary')::uuid, 'aal2');
select throws_ok($$ select public.update_ad_settings('{"ad_enabled": false}'::jsonb) $$, '42501', 'finance.insufficient_permission', 'a moderator cannot set prices');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok($$ select public.update_ad_settings('{"ad_enabled": false}'::jsonb) $$, '42501', 'auth.mfa_required', 'and only with MFA');
select tests.clear_auth();

-- 6. The cash category that books the income
select is((select count(*)::int from public.estates e
  where e.id <> '140a0000-0000-4000-8000-000000000001' and not exists (select 1 from public.cash_categories c where c.estate_id = e.id and c.code = 'umkm_ad' and c.direction = 'in' and c.is_system)),
  0, 'every existing estate has the Iklan UMKM income category');
select is((select name from public.cash_categories where estate_id = current_setting('test.estate')::uuid and code = 'umkm_ad'),
  'Iklan UMKM', 'named for the treasurer');
select lives_ok($$ select private.seed_estate_defaults('140a0000-0000-4000-8000-000000000001') $$, 'a new estate is seeded');
select is((select count(*)::int from public.cash_categories where estate_id = '140a0000-0000-4000-8000-000000000001' and code = 'umkm_ad'),
  1, 'with the Iklan UMKM category too');

select * from finish();
rollback;
