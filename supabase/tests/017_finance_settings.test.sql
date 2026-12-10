begin;
set search_path = public, extensions;
select plan(6);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
begin
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rt1', '11111111-1111-1111-1111-111111111103', true);
  perform set_config('test.estate', v_estate::text, true);
end $$;

-- 1. Bendahara with AAL1 rejected from update_finance_settings
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok(
  $$ select public.update_finance_settings('{"ipl_due_day": 15}'::jsonb) $$,
  '42501',
  'auth.mfa_required',
  'bendahara at AAL1 cannot update finance settings'
);

-- 2. Ketua RT at AAL2 cannot update finance settings
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal2');
select throws_ok(
  $$ select public.update_finance_settings('{"ipl_due_day": 15}'::jsonb) $$,
  '42501',
  'finance.insufficient_permission',
  'ketua_rt cannot call update_finance_settings'
);

-- 3. Bendahara at AAL2 updates finance settings
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.update_finance_settings('{"ipl_due_day": 15, "expense_approval_threshold": 3000000}'::jsonb);
select is(
  (select ipl_due_day::int from public.estate_settings where estate_id = current_setting('test.estate')::uuid),
  15,
  'bendahara updates ipl_due_day and threshold'
);

-- 4. Bendahara creates new cash account
insert into public.cash_accounts (estate_id, name, type, bank_name, account_number, account_holder, is_payment_destination, opening_balance, opening_date)
values ('00000000-0000-0000-0000-000000000001', 'Mandiri Cadangan', 'bank', 'Mandiri', '1330001122', 'Paguyuban KIR 2', false, 10000000, '2026-01-01');
select is(
  (select balance from public.v_cash_balances where name = 'Mandiri Cadangan'),
  10000000::bigint,
  'new cash account balance starts at opening_balance'
);

-- 5 & 6. Custom category created and system category mutation blocked (0 rows updated by RLS)
insert into public.cash_categories (estate_id, direction, name, is_system, sort_order)
values ('00000000-0000-0000-0000-000000000001', 'out', 'Dana Darurat RW', false, 20);
select ok(
  exists (select 1 from public.cash_categories where name = 'Dana Darurat RW' and not is_system),
  'bendahara can create custom cash category'
);

update public.cash_categories set code = 'hacked', name = 'Hacked' where code = 'ipl';
select is(
  (select count(*)::int from public.cash_categories where code = 'ipl'),
  1,
  'bendahara cannot modify system cash category'
);

select tests.clear_auth();
select * from finish();
rollback;
