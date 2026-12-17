begin;
set search_path = public, extensions;
select plan(18);

-- super_admin ...101, ketua_rw ...102, bendahara ...106, sekretaris ...107; estate kir2.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.bca', (select id::text from public.cash_accounts where estate_id = v_estate and type = 'bank' limit 1), true);
  perform set_config('test.cat', (select id::text from public.cash_categories where estate_id = v_estate and code = 'cleaning'), true);
end $$;

create function pg_temp.steps(p_id uuid)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(level || ':' || approver_role || ':' || decision, ',' order by level, decided_at), '')
  from public.approval_steps where ref_table = 'cash_transactions' and ref_id = p_id
$$;
create function pg_temp.tx_state(p_id uuid)
returns text
language sql
security definer
as $$ select status::text || '/' || approval_level from public.cash_transactions where id = p_id $$;
create function pg_temp.notices(p_user uuid, p_like text)
returns integer
language sql
security definer
as $$ select count(*)::int from public.notifications where user_id = p_user and category = 'approval' and title like p_like $$;
grant execute on function pg_temp.steps(uuid), pg_temp.tx_state(uuid), pg_temp.notices(uuid, text) to public;

-- A matrix: < 1 jt free, 1-10 jt Ketua RW, >= 10 jt Ketua RW then Super Admin
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_approval_rules('cash_expense', '[
  {"amount_from":0,"amount_to":999999,"levels":[]},
  {"amount_from":1000000,"amount_to":9999999,"levels":["ketua_rw"]},
  {"amount_from":10000000,"amount_to":null,"levels":["ketua_rw","super_admin"]}]'::jsonb);
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');

select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 500000, current_date, 'Kecil') as small \gset
select is(pg_temp.tx_state(:'small'), 'posted/0', 'an expense below the first range is posted at once');

select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 1500000, current_date, 'Menengah') as mid \gset
select is(pg_temp.tx_state(:'mid'), 'pending_approval/0', 'an expense in the middle range waits');
select is(pg_temp.notices(current_setting('test.rw')::uuid, 'Pengeluaran Rp 1.500.000 perlu persetujuan'), 1, 'the Ketua RW is told, with the amount written with dots');

-- Only the role the matrix names
select throws_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'mid'), '42501', 'finance.insufficient_permission', 'the treasurer is not the approver of this range');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, 'oke')$$, :'mid'), 'the Ketua RW approves the middle range');
select is(pg_temp.tx_state(:'mid'), 'posted/1', 'and it is posted');
select is(pg_temp.steps(:'mid'), '1:ketua_rw:approved', 'the decision is logged');

-- Two levels, in order
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 12000000, current_date, 'Besar') as big \gset
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_cash_transaction(:'big', null);
select is(pg_temp.tx_state(:'big'), 'pending_approval/1', 'after level 1 a large expense still waits');
select is(pg_temp.notices(current_setting('test.super')::uuid, 'Pengeluaran Rp 12.000.000 menunggu persetujuan tingkat 2'), 1, 'and level 2 is told');
select throws_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'big'), '42501', 'finance.insufficient_permission', 'the Ketua RW cannot also approve level 2');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'big'), 'the Super Admin approves level 2');
select is(pg_temp.tx_state(:'big') || ' ' || pg_temp.steps(:'big'), 'posted/2 1:ketua_rw:approved,2:super_admin:approved', 'it is posted with both steps logged');

-- The requester never approves their own request, at any level
select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 11000000, current_date, 'Oleh admin') as own \gset
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_cash_transaction(:'own', null);
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'own'), 'P0001', 'billing.self_review_forbidden', 'the Super Admin cannot approve level 2 of their own request');

-- Rejecting is decided by the same people, and is logged
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 2000000, current_date, 'Ditolak') as rej \gset
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select lives_ok(format($$select public.reject_cash_transaction(%L, 'tidak jelas')$$, :'rej'), 'the Ketua RW rejects a request at level 1');
select is(pg_temp.tx_state(:'rej') || ' ' || pg_temp.steps(:'rej'), 'rejected/0 1:ketua_rw:rejected', 'it is rejected and the rejection is logged');

-- The matrix can name another role
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_approval_rules('cash_expense', '[
  {"amount_from":0,"amount_to":999999,"levels":[]},
  {"amount_from":1000000,"amount_to":null,"levels":["sekretaris"]}]'::jsonb);
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 3000000, current_date, 'Oleh sekretaris') as sek \gset
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'sek'), '42501', 'finance.insufficient_permission', 'the Ketua RW is no longer the approver once the matrix names the secretary');
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'sek'), 'the secretary approves');
select is(pg_temp.tx_state(:'sek') || ' ' || pg_temp.steps(:'sek'), 'posted/1 1:sekretaris:approved', 'and the log names the secretary');

select tests.clear_auth();
select * from finish();
rollback;
