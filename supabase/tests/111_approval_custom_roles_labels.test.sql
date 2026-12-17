begin;
set search_path = public, extensions;
select plan(22);

-- super_admin ...101, ketua_rw ...102, bendahara ...106; estate kir2. A new member holds only a custom role.
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.wakil', tests.create_user('wakil111@kir2.test', v_estate)::text, true);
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

-- ---- display names
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select is(public.get_role_labels() ->> 'ketua_rw', 'Ketua Paguyuban', 'by default the role reads Ketua Paguyuban');
select throws_ok($$select public.set_role_labels('{"ketua_rw":"Ketua Paguyuban"}'::jsonb)$$, '42501', null, 'only the Super Admin renames roles');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok($$select public.set_role_labels('{"ketua_rw":"  Ketua Paguyuban  "}'::jsonb)$$, 'the Super Admin renames a role');
select is(public.get_role_labels() ->> 'ketua_rw', 'Ketua Paguyuban', 'the new name is used, trimmed');
select is(public.get_role_labels() ->> 'bendahara', 'Bendahara', 'other roles keep their names');
select throws_ok($$select public.set_role_labels('{"sekretaris":"ketua paguyuban"}'::jsonb)$$, 'P0001', 'approval.label_taken', 'two roles cannot read the same');
select throws_ok($$select public.set_role_labels('{"ketua_rw":"X"}'::jsonb)$$, 'P0001', 'common.invalid_input', 'a name needs at least two characters');
select throws_ok($$select public.set_role_labels('{"warga":"Warga"}'::jsonb)$$, 'P0001', 'common.invalid_input', 'only system roles can be renamed');
select is(
  pg_temp.q($$select count(*)::text from public.audit_logs where action = 'rpc:set_role_labels'$$),
  '1', 'a rename is in the audit log');

-- ---- a custom role as approver
select public.create_estate_role('Wakil Ketua', null, array['ketua_rw']::public.app_role[]) as wakil_role \gset
select throws_ok(
  format($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["custom:%s"]}]'::jsonb)$$, :'wakil_role'),
  'P0001', 'approval.role_unfilled', 'a custom role nobody holds cannot approve');
select public.assign_estate_role(current_setting('test.wakil')::uuid, :'wakil_role'::uuid);
select public.create_estate_role('Seksi Keamanan', null, array['koordinator_security']::public.app_role[]) as sec_role \gset
select public.assign_estate_role(current_setting('test.wakil')::uuid, :'sec_role'::uuid);
select throws_ok(
  format($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["custom:%s"]}]'::jsonb)$$, :'sec_role'),
  'P0001', 'approval.invalid_role', 'a custom role whose bundle cannot open the screens is refused');
select throws_ok(
  $$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":["custom:00000000-0000-0000-0000-00000000dead"]}]'::jsonb)$$,
  'P0001', 'approval.invalid_role', 'an unknown custom role is refused');
select throws_ok(
  format($$select public.set_approval_rules('cash_expense', '[{"amount_from":0,"amount_to":null,"levels":[["ketua_rw","custom:%s"],["custom:%s"]]}]'::jsonb)$$, :'wakil_role', :'wakil_role'),
  'P0001', 'approval.invalid_ranges', 'the same approver cannot be on two levels');

-- Level 1: the Ketua or the Wakil (any of them), level 2: the Super Admin
select lives_ok(
  format($$select public.set_approval_rules('cash_expense', '[
    {"amount_from":0,"amount_to":999999,"levels":[]},
    {"amount_from":1000000,"amount_to":null,"levels":[["ketua_rw","custom:%s"],"super_admin"]}]'::jsonb)$$, :'wakil_role'),
  'a level can name several approvers, system or custom');
select is(
  pg_temp.q($$select string_agg(l.value ->> 'name', ',' order by l.ordinality) from jsonb_array_elements(public.get_approval_matrix() -> 'cash_expense' -> 'ranges' -> 1 -> 'levels' -> 0) with ordinality l$$),
  'Ketua Paguyuban,Wakil Ketua', 'the matrix shows both approvers of the level, with the estate''s own names');

-- ---- the request reaches both, and either may approve
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.record_cash_transaction(current_setting('test.bca')::uuid, current_setting('test.cat')::uuid, 'out', 3000000, current_date, 'Dua penyetuju') as tx \gset
select is(
  pg_temp.q(format($$select count(*)::text from public.notifications where category = 'approval' and title like 'Pengeluaran Rp 3.000.000%%' and user_id in (%L, %L)$$, current_setting('test.rw'), current_setting('test.wakil'))),
  '2', 'the Ketua and the Wakil are both told');
select tests.authenticate_as(current_setting('test.wakil')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, 'oke')$$, :'tx'), 'the Wakil approves level 1');
select is(
  pg_temp.q(format($$select status::text || '/' || approval_level from public.cash_transactions where id = %L$$, :'tx')),
  'pending_approval/1', 'the expense then waits for level 2');
select is(
  pg_temp.q(format($$select (approver_role is null)::text || '/' || (approver_estate_role_id = %L)::text from public.approval_steps where ref_id = %L$$, :'wakil_role', :'tx')),
  'true/true', 'the log names the custom role that approved');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), '42501', 'finance.insufficient_permission', 'the Ketua is not an approver of level 2');
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok(format($$select public.approve_cash_transaction(%L, null)$$, :'tx'), 'the Super Admin approves level 2');
select is(
  pg_temp.q(format($$select status::text from public.cash_transactions where id = %L$$, :'tx')),
  'posted', 'and it is posted');

select tests.clear_auth();
select * from finish();
rollback;
