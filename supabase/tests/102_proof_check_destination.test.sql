begin;
set search_path = public, extensions;
select plan(7);

-- super_admin ...101; estate kir2, house C-12.
create function pg_temp.mkpay(p_account uuid)
returns uuid
language plpgsql
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into public.payments (id, estate_id, unit_id, method, amount, proof_paths, status, cash_account_id)
  values (v_id, '00000000-0000-0000-0000-000000000001', current_setting('test.unit')::uuid, 'transfer',
          150000, array['e/u/p/proof.jpg'], 'pending', p_account);
  return v_id;
end;
$$;

do $$
declare
  v_acc uuid;
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.unit', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
  delete from vault.secrets where name in ('supabase_project_url', 'internal_function_secret');
  insert into public.cash_accounts (estate_id, name, type, bank_name, account_number, account_holder, is_payment_destination, opening_date)
  values ('00000000-0000-0000-0000-000000000001', 'BCA Paguyuban', 'bank', 'BCA', '1234567890', 'Paguyuban Warga KIR 2', true, '2026-01-01')
  returning id into v_acc;
  perform set_config('test.acc', v_acc::text, true);
end $$;

select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_ai_check_settings(true, 'gemini/gemini-3.1-flash-lite', 'sk-test-abcdefgh1234') is null as ok \gset
select tests.clear_auth();

select pg_temp.mkpay(current_setting('test.acc')::uuid) as pay_a \gset
create temp table claimed as select * from public.claim_proof_checks(5);
select is((select count(*)::int from claimed), 1, 'the queued payment is claimed');
select is((select dest_bank from claimed), 'BCA', 'the claim names the destination bank');
select is((select dest_account_number from claimed), '1234567890', 'the claim carries the destination account number');
select is((select dest_account_holder from claimed), 'Paguyuban Warga KIR 2', 'the claim carries the account holder');
select is((select dest_name from claimed), 'BCA Paguyuban', 'the claim carries the account name');
drop table claimed;

-- A payment without a destination account claims with empty destination fields
select pg_temp.mkpay(null) as pay_b \gset
create temp table claimed2 as select * from public.claim_proof_checks(5);
select is((select dest_account_number from claimed2), null, 'no destination account means no destination fields');
select ok(not has_function_privilege('authenticated', 'public.claim_proof_checks(integer)', 'execute'), 'signed-in users still cannot claim checks');

select * from finish();
rollback;
