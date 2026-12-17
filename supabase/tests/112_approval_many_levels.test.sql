begin;
set search_path = public, extensions;
select plan(14);

-- super_admin ...101, ketua_rw ...102, sekretaris ...107, bendahara ...106; estate kir2.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.wakil', tests.create_user('wakil112@kir2.test', v_estate)::text, true);
  perform set_config('test.bca', (select id::text from public.cash_accounts where estate_id = v_estate and type = 'bank' limit 1), true);
  perform set_config('test.cat', (select id::text from public.cash_categories where estate_id = v_estate and code = 'cleaning'), true);
end $$;

create function pg_temp.q(p_sql text)
returns text
language plpgsql
security definer
as $$
declare
  v_out text;
begin
  execute p_sql into v_out;
  return v_out;
end;
$$;
grant execute on function pg_temp.q(text) to public;

select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.create_estate_role('Wakil Ketua', null, array['ketua_rw']::public.app_role[]) as wakil_role \gset
select public.assign_estate_role(current_setting('test.wakil')::uuid, :'wakil_role'::uuid);

-- ---- four levels, one approver each: Sekretaris, Wakil Ketua, Ketua, Admin Sistem
select lives_ok(
  format($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["sekretaris","custom:%s","ketua_rw","super_admin"]}]'::jsonb)$$, :'wakil_role'),
  'a matrix may have four levels');
select is(
  pg_temp.q($$select jsonb_array_length(public.get_approval_matrix() -> 'cash_expense' -> 'ranges' -> 0 -> 'levels')::text$$),
  '4', 'the matrix returns all four levels');
select is(
  pg_temp.q($$select max(level)::text from public.approval_rules where subject = 'cash_expense' and estate_id = '00000000-0000-0000-0000-000000000001'$$),
  '4', 'the rules table stores level 4');

-- ---- the request walks the levels in order
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 1500000, current_date, 'Empat tingkat') as tx \gset
select is(pg_temp.q(format($$select status::text || '/' || approval_level from public.cash_transactions where id = %L$$, :'tx')),
  'pending_approval/0', 'it starts waiting for level 1');

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), '42501', 'finance.insufficient_permission', 'the Ketua cannot skip ahead to level 3');
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), 'level 1: the Sekretaris approves');
select tests.authenticate_as(current_setting('test.wakil')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), 'level 2: the Wakil approves');
select is(pg_temp.q(format($$select status::text || '/' || approval_level from public.cash_transactions where id = %L$$, :'tx')),
  'pending_approval/2', 'it then waits for level 3');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), 'level 3: the Ketua approves');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), 'level 4: the Admin Sistem approves');
select is(pg_temp.q(format($$select status::text from public.cash_transactions where id = %L$$, :'tx')),
  'posted', 'and only then is it posted');
select is(pg_temp.q(format($$select count(*)::text from public.approval_steps where ref_id = %L and decision = 'approved'$$, :'tx')),
  '4', 'the log holds four approvals');

-- ---- the cap: eight levels are fine, nine are refused (needs nine different approvers)
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  i integer;
  v_user uuid;
  v_role uuid;
  v_refs jsonb := '["sekretaris","bendahara","ketua_rw","super_admin"]'::jsonb;
begin
  perform tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
  for i in 1..5 loop
    v_user := tests.create_user('cap' || i || '@kir2.test', v_estate);
    v_role := public.create_estate_role('Penyetuju ' || i, null, array['sekretaris']::public.app_role[]);
    perform public.assign_estate_role(v_user, v_role);
    v_refs := v_refs || to_jsonb('custom:' || v_role::text);
  end loop;
  perform set_config('test.nine', v_refs::text, true);
  perform set_config('test.eight', (v_refs - 8)::text, true);
end $$;
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok(
  format($$select public.set_approval_rules('bill_waiver', '[{"amount_from":0,"amount_to":null,"levels":%s}]'::jsonb)$$, current_setting('test.eight')),
  'eight levels are accepted');
select throws_ok(
  format($$select public.set_approval_rules('bill_waiver', '[{"amount_from":0,"amount_to":null,"levels":%s}]'::jsonb)$$, current_setting('test.nine')),
  'P0001', 'approval.invalid_ranges', 'nine levels are refused');

select tests.clear_auth();
select * from finish();
rollback;
