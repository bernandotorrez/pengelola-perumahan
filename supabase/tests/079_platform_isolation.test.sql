begin;
set search_path = public, extensions;
select plan(24);

-- Estate with real domain data in every sensitive table ---------------------------------------------------------------
insert into public.estates (id, name, slug, short_code) values
  ('79000000-0000-4000-8000-000000000001', 'Estate Data 79', 'data-79', 'DAT79');
insert into public.rts (id, estate_id, number) values ('79000000-0000-4000-8000-000000000011', '79000000-0000-4000-8000-000000000001', 1);
insert into public.blocks (id, estate_id, rt_id, code) values
  ('79000000-0000-4000-8000-000000000021', '79000000-0000-4000-8000-000000000001', '79000000-0000-4000-8000-000000000011', 'A');
insert into public.units (id, estate_id, block_id, rt_id, number, label) values
  ('79000000-0000-4000-8000-000000000031', '79000000-0000-4000-8000-000000000001', '79000000-0000-4000-8000-000000000021', '79000000-0000-4000-8000-000000000011', '1', 'A-1');
select set_config('test.admin', tests.create_user('admin79@kir2.test', '79000000-0000-4000-8000-000000000001',
  array['super_admin', 'bendahara', 'sekretaris']::public.app_role[])::text, true);
select tests.make_resident(tests.create_user('warga79@kir2.test', '79000000-0000-4000-8000-000000000001'),
  '79000000-0000-4000-8000-000000000031', 'verified', true);
insert into public.bills (estate_id, unit_id, rt_id, block_id, bill_type, amount, due_date, period) values
  ('79000000-0000-4000-8000-000000000001', '79000000-0000-4000-8000-000000000031', '79000000-0000-4000-8000-000000000011',
   '79000000-0000-4000-8000-000000000021', 'ipl', 150000, current_date, date_trunc('month', current_date)::date);
insert into public.payments (estate_id, unit_id, rt_id, method, amount, proof_paths) values
  ('79000000-0000-4000-8000-000000000001', '79000000-0000-4000-8000-000000000031', '79000000-0000-4000-8000-000000000011', 'transfer', 150000, array['x/y/z.jpg']);
insert into public.cash_accounts (id, estate_id, name, type, opening_date) values
  ('79000000-0000-4000-8000-000000000041', '79000000-0000-4000-8000-000000000001', 'Kas 79', 'cash', current_date);
select private.seed_estate_defaults('79000000-0000-4000-8000-000000000001');
insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, description)
  select '79000000-0000-4000-8000-000000000001', '79000000-0000-4000-8000-000000000041', c.id, 'in', 150000, current_date, 'Uji'
  from public.cash_categories c where c.estate_id = '79000000-0000-4000-8000-000000000001' and c.code = 'ipl';
insert into public.documents (id, estate_id, folder_id, title, access_level, file_path, mime_type, size_bytes)
  select '79000000-0000-4000-8000-000000000051', '79000000-0000-4000-8000-000000000001', f.id, 'Dokumen 79', 'residents',
    '79000000-0000-4000-8000-000000000001/79000000-0000-4000-8000-000000000051/a.pdf', 'application/pdf', 100
  from public.document_folders f where f.estate_id = '79000000-0000-4000-8000-000000000001' limit 1;

-- Sanity: the fixture is really there (as the table owner) ---------------------------------------------------------------
select ok(
  (select count(*) from public.residents where estate_id = '79000000-0000-4000-8000-000000000001') >= 1
  and (select count(*) from public.households where estate_id = '79000000-0000-4000-8000-000000000001') >= 1
  and (select count(*) from public.bills where estate_id = '79000000-0000-4000-8000-000000000001') >= 1
  and (select count(*) from public.payments where estate_id = '79000000-0000-4000-8000-000000000001') >= 1
  and (select count(*) from public.cash_transactions where estate_id = '79000000-0000-4000-8000-000000000001') >= 1
  and (select count(*) from public.documents where estate_id = '79000000-0000-4000-8000-000000000001') >= 1
  and (select count(*) from public.user_roles where estate_id = '79000000-0000-4000-8000-000000000001') >= 1,
  'fixture: the estate has residents, households, bills, payments, cash transactions, documents and roles');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select ok((select count(*) from public.residents) >= 1 and (select count(*) from public.bills) >= 1
  and (select count(*) from public.cash_transactions) >= 1 and (select count(*) from public.documents) >= 1,
  'control: the estate''s own super_admin does see that data');
select tests.clear_auth();

-- The platform admin (estate-less) -----------------------------------------------------------------------------------------
select set_config('test.platform', tests.create_user('platform79@satupagar.test')::text, true);
insert into public.platform_admins (user_id) values (current_setting('test.platform')::uuid);
select tests.authenticate_as(current_setting('test.platform')::uuid, 'aal2');

select is((select count(*)::int from public.residents), 0, 'platform admin reads no residents');
select is((select count(*)::int from public.households), 0, 'platform admin reads no households');
select is((select count(*)::int from public.bills), 0, 'platform admin reads no bills');
select is((select count(*)::int from public.payments), 0, 'platform admin reads no payments');
select is((select count(*)::int from public.cash_transactions), 0, 'platform admin reads no cash transactions');
select is((select count(*)::int from public.documents), 0, 'platform admin reads no documents');
select is((select count(*)::int from public.user_roles), 0, 'platform admin reads no user_roles');
select is((select count(*)::int from public.units), 0, 'platform admin reads no units');
select is((select count(*)::int from public.profiles where id <> current_setting('test.platform')::uuid), 0,
  'platform admin reads no other profile');
select is((select count(*)::int from public.estates), 0, 'platform admin reads no estate row directly (only through platform_list_estates)');
select is((select count(*)::int from public.audit_logs), 0, 'platform admin reads no audit log');
select throws_ok($$select count(*) from public.platform_admins$$, '42501', null, 'platform admin cannot read platform_admins');

-- Writes are refused too
select throws_ok(
  $$insert into public.bills (estate_id, unit_id, rt_id, block_id, bill_type, amount, due_date)
    values ('79000000-0000-4000-8000-000000000001', '79000000-0000-4000-8000-000000000031',
      '79000000-0000-4000-8000-000000000011', '79000000-0000-4000-8000-000000000021', 'ipl', 1, current_date)$$,
  '42501', null, 'platform admin cannot write a bill into an estate');

-- Estate RPCs refuse a platform admin (no estate, no roles)
select throws_ok($$select * from public.list_audit_logs()$$, '42501', 'common.forbidden', 'list_audit_logs refuses a platform admin');
select throws_ok($$select public.grant_role(gen_random_uuid(), 'bendahara')$$, '42501', 'common.forbidden',
  'grant_role refuses a platform admin');
select throws_ok($$select public.get_compliance_dashboard(date_trunc('month', current_date)::date)$$, '42501', null,
  'the compliance dashboard refuses a platform admin');

-- The only estate RPC they have returns counts, and only identity columns
select ok(not exists (
  select 1 from unnest((select proargnames from pg_proc where oid = 'public.platform_list_estates()'::regprocedure)) a
  where a ~ '(resident|household_name|nik|kk|bill|payment|cash|document|amount|email|phone)'),
  'platform_list_estates exposes no resident, finance, identity or document column');
select tests.clear_auth();

-- A platform admin whose profile still names an estate (guard bypassed) is still blind -------------------------------------------
select set_config('test.hybrid', current_setting('test.admin'), true);
alter table public.platform_admins disable trigger platform_admins_guard;
insert into public.platform_admins (user_id) values (current_setting('test.hybrid')::uuid);
alter table public.platform_admins enable trigger platform_admins_guard;
select tests.authenticate_as(current_setting('test.hybrid')::uuid, 'aal2');
select is((select count(*)::int from public.residents), 0, 'even with a stale estate on the profile: no residents');
select is((select count(*)::int from public.cash_transactions), 0, 'even with a stale estate on the profile: no cash transactions');
select is((select count(*)::int from public.documents), 0, 'even with a stale estate on the profile: no documents');
select is((select count(*)::int from public.user_roles), 0, 'even with a stale estate on the profile: no user_roles');
select tests.clear_auth();

-- Estate admins cannot see the platform either --------------------------------------------------------------------------------------
delete from public.platform_admins where user_id = current_setting('test.hybrid')::uuid;
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok($$select count(*) from public.platform_admins$$, '42501', null, 'estate admins cannot read platform_admins');
select tests.clear_auth();

select * from finish();
rollback;
