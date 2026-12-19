begin;
set search_path = public, extensions;
select plan(11);

-- Deleting a cash / bank account (D68). Seed: bendahara = ...106 (AAL2), sekretaris = ...107, warga = ...111,
-- default payment account 701 (BCA) with a balance and history.
\set estate '00000000-0000-0000-0000-000000000001'
\set bendahara '11111111-1111-1111-1111-111111111106'
\set sekretaris '11111111-1111-1111-1111-111111111107'

select tests.clear_auth();
insert into public.cash_accounts (id, estate_id, name, type, bank_name, account_number, opening_balance, opening_date) values
  ('16200000-0000-4000-8000-0000000000a1', :'estate', 'Rekening Salah Input', 'bank', 'BRI', '111', 0, '2026-01-01'),
  ('16200000-0000-4000-8000-0000000000a2', :'estate', 'Rekening Ada Saldo', 'bank', 'BRI', '222', 500000, '2026-01-01'),
  ('16200000-0000-4000-8000-0000000000a3', :'estate', 'Rekening Ada Transaksi', 'bank', 'BRI', '333', 0, '2026-01-01'),
  ('16200000-0000-4000-8000-0000000000a4', :'estate', 'Rekening Dipakai Pengaturan', 'bank', 'BRI', '444', 0, '2026-01-01'),
  ('16200000-0000-4000-8000-0000000000a5', :'estate', 'Rekening Dipakai Iuran', 'bank', 'BRI', '555', 0, '2026-01-01');
insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, status, description)
select :'estate', '16200000-0000-4000-8000-0000000000a3', c.id, 'in', 10000, current_date, 'posted', 'uji'
from public.cash_categories c where c.estate_id = :'estate' and c.direction = 'in' limit 1;
update public.estate_settings set levy_payment_cash_account_id = null where estate_id = :'estate';
update public.estate_settings set ipl_payment_cash_account_id = '16200000-0000-4000-8000-0000000000a4' where estate_id = :'estate';
insert into public.levies (estate_id, name, amount, due_date, status, cash_account_id)
values (:'estate', 'Iuran uji', 10000, '2031-01-01', 'draft', '16200000-0000-4000-8000-0000000000a5');

select tests.authenticate_as(:'sekretaris', 'aal2');
select throws_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a1') $t$, '42501', 'finance.insufficient_permission',
  'only the treasurer or the system admin deletes an account');
select tests.authenticate_as(:'bendahara', 'aal1');
select throws_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a1') $t$, '42501', 'auth.mfa_required',
  'deleting needs the second factor');

select tests.authenticate_as(:'bendahara', 'aal2');
select throws_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a2') $t$, 'P0001', 'finance.account_has_balance',
  'an account with an opening balance is kept');
select throws_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a3') $t$, 'P0001', 'finance.account_has_transactions',
  'an account with any transaction is kept');
select throws_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a4') $t$, 'P0001', 'finance.account_in_use',
  'an account named in the settings is kept');
select throws_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a5') $t$, 'P0001', 'finance.account_in_use',
  'an account a levy points at is kept');
select throws_ok($t$ select public.delete_cash_account('00000000-0000-0000-0000-000000000701') $t$, 'P0001', null,
  'the seeded account with a balance and history is kept');
select throws_ok($t$ select public.delete_cash_account(gen_random_uuid()) $t$, 'P0001', 'common.not_found',
  'an unknown account is not found');

select lives_ok($t$ select public.delete_cash_account('16200000-0000-4000-8000-0000000000a1') $t$,
  'an empty, unused account is deleted');
select tests.clear_auth();
select is((select count(*)::int from public.cash_accounts where id = '16200000-0000-4000-8000-0000000000a1'), 0, 'and it is gone');
select is((select count(*)::int from public.audit_logs where action = 'rpc:delete_cash_account'
  and record_id = '16200000-0000-4000-8000-0000000000a1'), 1, 'the deletion is audited');

select * from finish();
rollback;
