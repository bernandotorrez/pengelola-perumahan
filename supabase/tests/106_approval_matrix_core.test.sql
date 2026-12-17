begin;
set search_path = public, extensions;
select plan(29);

-- super_admin ...101, ketua_rw ...102, ketua_rt1 ...103, bendahara ...106; estate kir2 (threshold default 2.000.000).
do $$
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.estate', '00000000-0000-0000-0000-000000000001', true);
end $$;

create function pg_temp.chain(p_subject text, p_amount bigint)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(approver_role::text, ',' order by level), '')
  from private.approval_chain('00000000-0000-0000-0000-000000000001', p_subject, p_amount)
$$;
create function pg_temp.audit_count()
returns integer
language sql
security definer
as $$ select count(*)::int from public.audit_logs where action = 'rpc:set_approval_rules' and table_name = 'approval_rules' $$;
create function pg_temp.notice_count()
returns integer
language sql
security definer
as $$ select count(*)::int from public.notifications where category = 'approval' and title like 'Matriks persetujuan diubah%' $$;
grant execute on function pg_temp.chain(text, bigint), pg_temp.audit_count(), pg_temp.notice_count() to public;

-- 1. Built-in defaults equal today's behaviour
select is((select count(*)::int from private.approval_chain(current_setting('test.estate')::uuid, 'cash_expense', 1999999)), 0, 'an expense below the threshold needs no approval');
select is((select approver_role::text from private.approval_chain(current_setting('test.estate')::uuid, 'cash_expense', 2000000)), 'ketua_rw', 'at the threshold the Ketua RW approves');
select is((select approver_role::text from private.approval_chain(current_setting('test.estate')::uuid, 'bill_waiver', 150000)), 'ketua_rw', 'a waiver is approved by the Ketua RW');
select is((select count(*)::int from private.approval_chain(current_setting('test.estate')::uuid, 'receipt_void', 1000000)), 0, 'voiding a receipt needs no approval by default');
select is((select count(*)::int from private.approval_chain(current_setting('test.estate')::uuid, 'levy_publish', 9000000)), 0, 'publishing a levy needs no approval by default');
select is((select count(*)::int from private.approval_chain(current_setting('test.estate')::uuid, 'asset_loan', 0)), 0, 'asset loans have no rule by default (the asset flag decides)');
update public.estate_settings set expense_approval_threshold = 5000000 where estate_id = current_setting('test.estate')::uuid;
select is((select count(*)::int from private.approval_chain(current_setting('test.estate')::uuid, 'cash_expense', 4999999)), 0, 'the default follows the saved threshold');
update public.estate_settings set expense_approval_threshold = 2000000 where estate_id = current_setting('test.estate')::uuid;

-- 2. Only the Super Admin with MFA changes the matrix
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":[]}]'::jsonb)$$, '42501', null, 'ketua_rw cannot change the matrix');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal1');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":[]}]'::jsonb)$$, '42501', null, 'changing the matrix needs aal2');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');

-- 3. Validation
select throws_ok($$select public.set_approval_rules('bogus', '[{"amount_from":0,"amount_to":null,"levels":[]}]'::jsonb)$$, 'P0001', 'common.invalid_input', 'an unknown process is refused');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":100,"amount_to":null,"levels":[]}]'::jsonb)$$, 'P0001', 'approval.invalid_ranges', 'the ranges must start at 0');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":999,"levels":[]},{"amount_from":2000,"amount_to":null,"levels":[]}]'::jsonb)$$, 'P0001', 'approval.invalid_ranges', 'a gap between ranges is refused');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":2000,"levels":[]},{"amount_from":1500,"amount_to":null,"levels":[]}]'::jsonb)$$, 'P0001', 'approval.invalid_ranges', 'overlapping ranges are refused');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":1999,"levels":[]}]'::jsonb)$$, 'P0001', 'approval.invalid_ranges', 'the last range must be open-ended');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["warga"]}]'::jsonb)$$, 'P0001', 'approval.invalid_role', 'a resident cannot be an approver');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["ketua_rw","super_admin","bendahara"]}]'::jsonb)$$, 'P0001', 'approval.invalid_ranges', 'at most two levels');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["ketua_rw","ketua_rw"]}]'::jsonb)$$, 'P0001', 'approval.invalid_ranges', 'two levels need two different roles');
select tests.clear_auth();
update public.user_roles set revoked_at = now() where role = 'sekretaris' and estate_id = current_setting('test.estate')::uuid;
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["sekretaris"]}]'::jsonb)$$, 'P0001', 'approval.role_unfilled', 'a role nobody holds cannot be an approver');

-- 4. A valid matrix is used instead of the defaults
select lives_ok($$select public.set_approval_rules('cash_expense', '[
  {"amount_from":0,"amount_to":999999,"levels":[]},
  {"amount_from":1000000,"amount_to":9999999,"levels":["ketua_rw"]},
  {"amount_from":10000000,"amount_to":null,"levels":["ketua_rw","super_admin"]}]'::jsonb)$$, 'a valid matrix is saved');
select is(pg_temp.chain('cash_expense', 999999), '', 'below the first range nothing is needed');
select is(pg_temp.chain('cash_expense', 1000000), 'ketua_rw', 'the middle range needs the Ketua RW');
select is(pg_temp.chain('cash_expense', 10000000), 'ketua_rw,super_admin', 'the top range needs two levels in order');
select is((public.get_approval_matrix() -> 'cash_expense' ->> 'is_default')::boolean, false, 'the matrix reports it is no longer the default');
select is(pg_temp.audit_count(), 1, 'the change is in the audit log');
select is(pg_temp.notice_count(), 1, 'the Ketua RW is told the matrix changed');

-- 5. Back to the default
select lives_ok($$select public.reset_approval_rules('cash_expense')$$, 'a process can be reset to the default');
select is((public.get_approval_matrix() -> 'cash_expense' ->> 'is_default')::boolean, true, 'and is the default again');

-- 6. Reading: the board may read, a resident may not
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select lives_ok($$select public.get_approval_matrix()$$, 'the board can read the matrix');
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select throws_ok($$select public.get_approval_matrix()$$, '42501', null, 'a resident cannot');

select tests.clear_auth();
select * from finish();
rollback;
