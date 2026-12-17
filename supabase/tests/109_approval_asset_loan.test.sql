begin;
set search_path = public, extensions;
select plan(12);

-- super_admin ...101, ketua_rw ...102, sekretaris ...107, warga C-12 ...111 (verified household); estate kir2.
do $$
declare
  v_asset uuid := gen_random_uuid();
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  insert into public.assets (id, estate_id, name, kind, total_quantity, requires_approval, max_days, rental_fee)
  values (v_asset, '00000000-0000-0000-0000-000000000001', 'Tenda Uji Matriks', 'item', 5, false, 3, 0);
  perform set_config('test.asset', v_asset::text, true);
end $$;

create function pg_temp.loan_state(p_id uuid)
returns text
language sql
security definer
as $$ select status::text || '/' || approval_level from public.asset_loans where id = p_id $$;
create function pg_temp.steps(p_id uuid)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(level || ':' || approver_role || ':' || decision, ',' order by level, decided_at), '')
  from public.approval_steps where ref_table = 'asset_loans' and ref_id = p_id
$$;
create function pg_temp.notices(p_user uuid, p_like text)
returns integer
language sql
security definer
as $$ select count(*)::int from public.notifications where user_id = p_user and category = 'approval' and title like p_like $$;
grant execute on function pg_temp.loan_state(uuid), pg_temp.steps(uuid), pg_temp.notices(uuid, text) to public;

-- Without a matrix an asset that does not ask for approval is lent at once, as before
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_free', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '1 day', now() + interval '2 days', 'Tanpa matriks')::text, true);
select is(pg_temp.loan_state(current_setting('test.loan_free')::uuid), 'approved/0', 'without a matrix nothing changes');

-- A matrix for loans: the Ketua RW and then the Super Admin
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok($$select public.set_approval_rules('asset_loan', '[{"amount_from":0,"amount_to":null,"levels":["bendahara"]}]'::jsonb)$$, 'P0001', 'approval.invalid_role', 'the treasurer cannot be an approver of loans');
select public.set_approval_rules('asset_loan', '[{"amount_from":0,"amount_to":null,"levels":["ketua_rw","super_admin"]}]'::jsonb);
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_a', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '3 days', now() + interval '4 days', 'Dengan matriks')::text, true);
select is(pg_temp.loan_state(current_setting('test.loan_a')::uuid), 'requested/0', 'with a matrix every loan waits, even for an asset that does not ask');
select is(pg_temp.notices(current_setting('test.rw')::uuid, 'Peminjaman Tenda Uji Matriks menunggu persetujuan'), 1, 'the first approver is told');

select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select throws_ok(format($$select public.decide_asset_loan(%L, 'approve')$$, current_setting('test.loan_a')), '42501', null, 'the secretary is not named by the matrix');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select lives_ok(format($$select public.decide_asset_loan(%L, 'approve')$$, current_setting('test.loan_a')), 'the Ketua RW approves level 1');
select is(pg_temp.loan_state(current_setting('test.loan_a')::uuid) || ' ' || pg_temp.steps(current_setting('test.loan_a')::uuid), 'requested/1 1:ketua_rw:approved', 'the loan still waits for level 2');
select throws_ok(format($$select public.decide_asset_loan(%L, 'approve')$$, current_setting('test.loan_a')), '42501', null, 'the Ketua RW cannot also take level 2');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok(format($$select public.decide_asset_loan(%L, 'approve')$$, current_setting('test.loan_a')), 'the Super Admin takes level 2');
select is(pg_temp.loan_state(current_setting('test.loan_a')::uuid), 'approved/1', 'the loan is approved');

-- A rejection at level 1 needs a reason, ends the request and is logged
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_b', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '6 days', now() + interval '7 days', 'Akan ditolak')::text, true);
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.decide_asset_loan(current_setting('test.loan_b')::uuid, 'reject', 'Bentrok kegiatan');
select is(pg_temp.loan_state(current_setting('test.loan_b')::uuid) || ' ' || pg_temp.steps(current_setting('test.loan_b')::uuid), 'rejected/0 1:ketua_rw:rejected', 'a rejection ends the request and is logged');

-- Reset: back to the asset's own flag
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.reset_approval_rules('asset_loan');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select set_config('test.loan_c', public.request_asset_loan(current_setting('test.asset')::uuid, 1, now() + interval '9 days', now() + interval '10 days', 'Setelah reset')::text, true);
select is(pg_temp.loan_state(current_setting('test.loan_c')::uuid), 'approved/0', 'after a reset loans follow the asset again');

select tests.clear_auth();
select * from finish();
rollback;
