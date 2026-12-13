begin;
set search_path = public, extensions;
select plan(14);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_other uuid := '00000000-0000-0000-0000-000000000002';
  v_admin uuid;
  v_rt_new uuid;
  v_rt_head uuid;
  v_rt_other uuid;
  v_ketua uuid;
  v_block uuid;
begin
  v_admin := tests.create_user('rt-admin@kir2.test', v_estate, array['super_admin']::public.app_role[]);
  insert into public.rts (estate_id, number, name) values (v_estate, 41, 'RT Uji Kosong') returning id into v_rt_new;
  insert into public.rts (estate_id, number) values (v_estate, 42) returning id into v_rt_head;
  insert into public.rts (estate_id, number) values (v_other, 43) returning id into v_rt_other;
  insert into public.blocks (estate_id, rt_id, code) values (v_estate, v_rt_new, 'Z1') returning id into v_block;
  v_ketua := tests.create_user('rt-head@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_rt_head);
  perform set_config('test.admin', v_admin::text, true);
  perform set_config('test.ketua', v_ketua::text, true);
  perform set_config('test.rt_new', v_rt_new::text, true);
  perform set_config('test.rt_head', v_rt_head::text, true);
  perform set_config('test.rt_other', v_rt_other::text, true);
  perform set_config('test.rt_occupied', (select rt_id::text from public.units where label = 'C-12' and estate_id = v_estate), true);
end $$;

-- non-admins are refused
select tests.authenticate_as(current_setting('test.ketua')::uuid, 'aal2');
select throws_ok(format($$select public.update_rt(%L, 'X')$$, current_setting('test.rt_new')), '42501', null, 'ketua_rt cannot rename');
select throws_ok(format($$select public.set_rt_active(%L, false)$$, current_setting('test.rt_new')), '42501', null, 'ketua_rt cannot deactivate');

-- MFA is required
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal1');
select throws_ok(format($$select public.update_rt(%L, 'X')$$, current_setting('test.rt_new')), '42501', null, 'rename needs aal2');

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select lives_ok(format($$select public.update_rt(%L, '  RT Mawar  ')$$, current_setting('test.rt_new')), 'super_admin renames');
select is((select name from public.rts where id = current_setting('test.rt_new')::uuid), 'RT Mawar', 'name is trimmed and saved');
select throws_ok(format($$select public.update_rt(%L, 'X')$$, current_setting('test.rt_other')), 'P0001', 'common.not_found', 'cannot touch another estate''s RT');
select throws_ok(format($$update public.rts set number = 77 where id = %L$$, current_setting('test.rt_new')), '42501', null, 'direct UPDATE of number is not granted');

-- deactivation guards
select throws_ok(format($$select public.set_rt_active(%L, false)$$, current_setting('test.rt_occupied')), 'P0001', 'rt.has_households', 'RT with households cannot be deactivated');
select throws_ok(format($$select public.set_rt_active(%L, false)$$, current_setting('test.rt_head')), 'P0001', 'rt.has_head', 'RT with an active head cannot be deactivated');

select lives_ok(format($$select public.set_rt_active(%L, false)$$, current_setting('test.rt_new')), 'empty RT can be deactivated');
select is((select is_active from public.rts where id = current_setting('test.rt_new')::uuid), false, 'RT is inactive');
select throws_ok(
  format($$insert into public.blocks (estate_id, rt_id, code) values ('00000000-0000-0000-0000-000000000001', %L, 'Z2')$$, current_setting('test.rt_new')),
  'P0001', 'rt.inactive', 'no new block under an inactive RT');

select lives_ok(format($$select public.set_rt_active(%L, true)$$, current_setting('test.rt_new')), 'RT can be reactivated');
select is(
  (select count(*)::int from public.audit_logs where action in ('rpc:update_rt', 'rpc:set_rt_active') and record_id = current_setting('test.rt_new')::uuid),
  3, 'rename, deactivate and reactivate are audited');

select * from finish();
rollback;
