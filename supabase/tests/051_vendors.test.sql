begin;
set search_path = public, extensions;
select plan(13);

insert into public.estates (id, name, slug, short_code)
values ('a5100000-0000-4000-8000-000000000001', 'Estate Vendor A', 'vendor-a', 'VNDA'),
  ('a5100000-0000-4000-8000-000000000002', 'Estate Vendor B', 'vendor-b', 'VNDB');

select set_config('test.v_secretary', tests.create_user('v-secretary@kir2.test',
  'a5100000-0000-4000-8000-000000000001', '{sekretaris}')::text, true);
select set_config('test.v_treasurer', tests.create_user('v-treasurer@kir2.test',
  'a5100000-0000-4000-8000-000000000001', '{bendahara}')::text, true);
select set_config('test.v_chair', tests.create_user('v-chair@kir2.test',
  'a5100000-0000-4000-8000-000000000001', '{ketua_rw}')::text, true);
select set_config('test.v_rt', tests.create_user('v-rt@kir2.test',
  'a5100000-0000-4000-8000-000000000001', '{koordinator_security}')::text, true);
select set_config('test.v_guard', tests.create_user('v-guard@kir2.test',
  'a5100000-0000-4000-8000-000000000001', '{security}')::text, true);
select set_config('test.v_foreign', tests.create_user('v-foreign@kir2.test',
  'a5100000-0000-4000-8000-000000000002', '{bendahara}')::text, true);

insert into public.vendors (id, estate_id, name, category)
values ('a5100000-0000-4000-8000-000000000021', 'a5100000-0000-4000-8000-000000000001', 'CV Taman Asri', 'landscaping'),
  ('a5100000-0000-4000-8000-000000000022', 'a5100000-0000-4000-8000-000000000002', 'CV Estate Lain', 'cleaning');

select ok(not has_table_privilege('anon', 'public.vendor_bank_accounts', 'select'), 'anonymous users cannot read bank accounts');
select ok(not has_table_privilege('authenticated', 'public.vendor_bank_accounts', 'insert'),
  'bank accounts are written only through the RPC');

select tests.authenticate_as(current_setting('test.v_guard')::uuid, 'aal1');
select is((select count(*) from public.vendors), 0::bigint, 'security cannot read the vendor register');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.v_secretary')::uuid, 'aal2');
select is((select array_agg(name) from public.vendors), array['CV Taman Asri'], 'the board reads only its own estate vendors');
select lives_ok(
  $$insert into public.vendors(estate_id, name, category, phone) values ('a5100000-0000-4000-8000-000000000001', 'PT Listrik Jaya', 'electrical', '0812')$$,
  'the secretary can add a vendor');
select lives_ok(
  $$select public.set_vendor_bank_account('a5100000-0000-4000-8000-000000000021', 'BCA', '123 456-7890', 'Taman Asri')$$,
  'the secretary can store a bank account');
select is((select bank_account_masked from public.vendors where id = 'a5100000-0000-4000-8000-000000000021'),
  'BCA ••••7890', 'the vendor row exposes only the masked account');
select is((select count(*) from public.vendor_bank_accounts), 0::bigint, 'the secretary cannot read the full account back');
select throws_ok(
  $$select public.set_vendor_bank_account('a5100000-0000-4000-8000-000000000021', 'BCA', 'abc', 'Taman Asri')$$,
  'P0001', 'vendors.invalid_bank_account', 'the account number must be numeric');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.v_treasurer')::uuid, 'aal1');
select is((select count(*) from public.vendor_bank_accounts), 0::bigint, 'the treasurer needs MFA to read bank accounts');
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.v_treasurer')::uuid, 'aal2');
select is((select account_number from public.vendor_bank_accounts), '1234567890', 'the treasurer reads the full account');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.v_rt')::uuid, 'aal2');
select is((select count(*) from public.vendor_bank_accounts), 0::bigint, 'other board roles cannot read bank accounts');
select tests.clear_auth();

select tests.authenticate_as(current_setting('test.v_foreign')::uuid, 'aal2');
select is((select count(*) from public.vendor_bank_accounts), 0::bigint, 'another estate cannot read bank accounts');

select * from finish();
rollback;
