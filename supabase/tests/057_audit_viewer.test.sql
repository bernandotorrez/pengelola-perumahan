begin;
set search_path = public, extensions;
select plan(19);

-- Seeded users: 101 super_admin, 102 ketua_rw, 107 sekretaris, 111 warga
do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_other_estate uuid := gen_random_uuid();
  v_actor uuid := '11111111-1111-1111-1111-111111111106';
  v_rec uuid := gen_random_uuid();
begin
  insert into public.estates (id, name, slug, short_code) values (v_other_estate, 'Estate Audit Lain', 'audit-other', 'AUDO');

  insert into public.audit_logs (estate_id, actor_id, action, table_name, record_id, old_data, new_data, created_at) values
    (v_estate, v_actor, 'insert', 'zz_audit', v_rec, null, '{"id":"x","status":"draft","nik_enc":"hidden"}', '2026-01-01 10:00:00+00'),
    (v_estate, v_actor, 'update', 'zz_audit', v_rec, '{"status":"draft","note":"a","updated_at":"1"}', '{"status":"final","note":"a","updated_at":"2","nik":"3171234567890001"}', '2026-01-02 10:00:00+00'),
    (v_estate, v_actor, 'update', 'zz_audit', v_rec, '{"status":"final"}', '{"status":"void"}', '2026-01-03 10:00:00+00'),
    (v_estate, v_actor, 'update', 'zz_audit', v_rec, '{"status":"void"}', '{"status":"void"}', '2026-01-03 10:00:00+00'),
    (v_estate, '11111111-1111-1111-1111-111111111107', 'rpc:zz_action', 'zz_other', v_rec, null, '{"ok":true}', '2026-01-04 10:00:00+00'),
    (v_other_estate, v_actor, 'update', 'zz_audit', v_rec, '{"a":1}', '{"a":2}', '2026-01-05 10:00:00+00');
  perform set_config('test.rec', v_rec::text, true);
end $$;

-- Access
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal1');
select throws_ok($$ select * from public.list_audit_logs() $$, '42501', 'common.forbidden', 'super_admin without MFA is refused');
select tests.authenticate_as('11111111-1111-1111-1111-111111111107', 'aal2');
select throws_ok($$ select * from public.list_audit_logs() $$, '42501', 'common.forbidden', 'sekretaris is refused');
select throws_ok($$ select public.get_audit_filter_options() $$, '42501', 'common.forbidden', 'sekretaris cannot read filter options');
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal2');
select throws_ok($$ select * from public.list_audit_logs() $$, '42501', 'common.forbidden', 'resident is refused');
select tests.authenticate_as('11111111-1111-1111-1111-111111111102', 'aal2');
select lives_ok($$ select * from public.list_audit_logs() $$, 'ketua_rw with MFA may read the log (docs/05 section 4)');

-- Filters and ordering
select tests.authenticate_as('11111111-1111-1111-1111-111111111101', 'aal2');
select is(
  (select count(*)::int from public.list_audit_logs(null, 'zz_audit')), 4, 'table filter returns only this estate rows');
select is(
  (select count(*)::int from public.list_audit_logs(null, null, 'rpc:zz_action')), 1, 'action filter');
select is(
  (select count(*)::int from public.list_audit_logs('11111111-1111-1111-1111-111111111107', 'zz_other')), 1, 'actor filter');
select is(
  (select count(*)::int from public.list_audit_logs(null, 'zz_audit', null, '2026-01-02 00:00:00+00', '2026-01-03 12:00:00+00')), 3,
  'date range filter is inclusive of from and exclusive of to');
select is(
  (select string_agg(id::text, ',' order by created_at desc, id desc) = string_agg(id::text, ',')
   from public.list_audit_logs(null, 'zz_audit')),
  true, 'rows come newest first');

-- Keyset pagination across a created_at tie
create temp table page1 on commit drop as select * from public.list_audit_logs(null, 'zz_audit', null, null, null, 2);
select is((select count(*)::int from page1), 2, 'first page honours the limit');
create temp table page2 on commit drop as
  select l.* from public.list_audit_logs(null, 'zz_audit', null, null, null, 2,
    (select created_at from page1 order by created_at, id limit 1), (select id from page1 order by created_at, id limit 1)) l;
select is((select count(*)::int from page2), 2, 'second page returns the remaining rows');
select is(
  (select count(*)::int from page1 p1 join page2 p2 on p1.id = p2.id), 0, 'pages never overlap, even for rows sharing a timestamp');
select is(
  (select count(*)::int from public.list_audit_logs(null, 'zz_audit', null, null, null, 100,
     (select min(created_at) from page2), (select min(id) from page2))), 0, 'cursor after the oldest row returns nothing');

-- Changed fields only, no values
select is(
  (select changed_fields from public.list_audit_logs(null, 'zz_audit', 'update', '2026-01-02 00:00:00+00', '2026-01-02 23:00:00+00')),
  array['nik','status'], 'update shows changed column names without updated_at');
select is(
  (select changed_fields from public.list_audit_logs(null, 'zz_audit', 'insert')),
  array['id','nik_enc','status'], 'insert lists the stored column names');
select is(
  (select count(*)::int from public.list_audit_logs(null, 'zz_audit') l
   where l.changed_fields::text like '%3171234567890001%' or to_jsonb(l)::text like '%3171234567890001%'), 0,
  'no identity value is ever returned');
select is(
  (select count(*)::int from public.list_audit_logs(null, 'zz_audit') where changed_fields = '{}'), 1,
  'an update that changes nothing yields an empty field list');

-- Filter options
select is(
  (select jsonb_array_length(public.get_audit_filter_options() -> 'tables') >= 2), true, 'filter options list tables');

select tests.clear_auth();
select * from finish();
rollback;
