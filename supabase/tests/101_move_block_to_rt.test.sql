begin;
set search_path = public, extensions;
select plan(20);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_other uuid := '00000000-0000-0000-0000-000000000002';
  v_admin uuid;
  v_ketua uuid;
  v_block uuid;
  v_old_rt uuid;
  v_new_rt uuid;
  v_rt_inactive uuid;
  v_rt_other uuid;
  v_block_other uuid;
begin
  select u.block_id, u.rt_id into v_block, v_old_rt from public.units u where u.label = 'C-12' and u.estate_id = v_estate;
  v_admin := tests.create_user('move-admin@kir2.test', v_estate, array['super_admin']::public.app_role[]);
  v_ketua := tests.create_user('move-head@kir2.test', v_estate, array['ketua_rt']::public.app_role[], v_old_rt);
  insert into public.rts (estate_id, number) values (v_estate, 51) returning id into v_new_rt;
  perform set_config('test.admin', v_admin::text, true);
  perform set_config('test.ketua', v_ketua::text, true);
  perform set_config('test.block', v_block::text, true);
  perform set_config('test.old_rt', v_old_rt::text, true);
  perform set_config('test.new_rt', v_new_rt::text, true);
  insert into public.rts (estate_id, number, is_active) values (v_estate, 52, false) returning id into v_rt_inactive;
  insert into public.rts (estate_id, number) values (v_other, 53) returning id into v_rt_other;
  insert into public.blocks (estate_id, rt_id, code) values (v_other, v_rt_other, 'Q9') returning id into v_block_other;
  perform set_config('test.rt_inactive', v_rt_inactive::text, true);
  perform set_config('test.rt_other', v_rt_other::text, true);
  perform set_config('test.block_other', v_block_other::text, true);
  -- what must stay behind: bills and moved-out households of the block keep their RT
  perform set_config('test.bills_old', (select count(*) from public.bills b join public.units u on u.id = b.unit_id
    where u.block_id = v_block and b.rt_id = v_old_rt)::text, true);
  perform set_config('test.out_old', (select count(*) from public.households h join public.units u on u.id = h.unit_id
    where u.block_id = v_block and h.status = 'moved_out' and h.rt_id = v_old_rt)::text, true);
  perform set_config('test.units_in_block', (select count(*) from public.units where block_id = v_block)::text, true);
  perform set_config('test.active_hh', (select count(*) from public.households h join public.units u on u.id = h.unit_id
    where u.block_id = v_block and h.status <> 'moved_out')::text, true);
end $$;

-- refused
select tests.authenticate_as(current_setting('test.ketua')::uuid, 'aal2');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.new_rt')),
  '42501', null, 'ketua_rt cannot move a block');
select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal1');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.new_rt')),
  '42501', null, 'moving a block needs aal2');

select tests.authenticate_as(current_setting('test.admin')::uuid, 'aal2');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block_other'), current_setting('test.new_rt')),
  'P0001', 'common.not_found', 'cannot move another estate''s block');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.rt_other')),
  'P0001', 'common.not_found', 'cannot move a block into another estate''s RT');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.rt_inactive')),
  'P0001', 'rt.inactive', 'cannot move a block into an inactive RT');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.old_rt')),
  'P0001', 'common.invalid_input', 'moving a block to the RT it is already in is rejected');
select throws_ok($$select public.move_block_to_rt(null, null)$$, 'P0001', 'common.invalid_input', 'missing arguments are invalid input');

-- a direct update can no longer move a block and leave its houses behind
select throws_ok(format($$update public.blocks set rt_id = %L where id = %L$$, current_setting('test.new_rt'), current_setting('test.block')),
  '42501', null, 'rt_id of a block cannot be updated directly');

-- the move
select is(
  public.move_block_to_rt(current_setting('test.block')::uuid, current_setting('test.new_rt')::uuid),
  current_setting('test.units_in_block')::int,
  'returns the number of houses that moved with the block'
);
select is((select rt_id from public.blocks where id = current_setting('test.block')::uuid), current_setting('test.new_rt')::uuid, 'the block is in the new RT');
select is((select count(*)::int from public.units where block_id = current_setting('test.block')::uuid and rt_id <> current_setting('test.new_rt')::uuid),
  0, 'every house of the block follows');
select is((select count(*)::int from public.households h join public.units u on u.id = h.unit_id
           where u.block_id = current_setting('test.block')::uuid and h.status <> 'moved_out' and h.rt_id = current_setting('test.new_rt')::uuid),
  current_setting('test.active_hh')::int, 'current households follow');
select is((select count(*)::int from public.residents r join public.households h on h.id = r.household_id join public.units u on u.id = h.unit_id
           where u.block_id = current_setting('test.block')::uuid and h.status <> 'moved_out' and r.rt_id <> current_setting('test.new_rt')::uuid),
  0, 'residents of current households follow');
select is((select count(*)::int from public.bills b join public.units u on u.id = b.unit_id
           where u.block_id = current_setting('test.block')::uuid and b.rt_id = current_setting('test.old_rt')::uuid),
  current_setting('test.bills_old')::int, 'existing bills keep the RT they were issued under');
select is((select count(*)::int from public.households h join public.units u on u.id = h.unit_id
           where u.block_id = current_setting('test.block')::uuid and h.status = 'moved_out' and h.rt_id = current_setting('test.old_rt')::uuid),
  current_setting('test.out_old')::int, 'moved-out households stay in the RT of their time');
select is((select label from public.units where label = 'C-12' and estate_id = '00000000-0000-0000-0000-000000000001'), 'C-12', 'house labels do not change');
select is((select count(*)::int from public.audit_logs where action = 'rpc:move_block_to_rt' and record_id = current_setting('test.block')::uuid),
  1, 'the move is written to the audit log');
select is((select new_data ->> 'to_rt_id' from public.audit_logs where action = 'rpc:move_block_to_rt' and record_id = current_setting('test.block')::uuid),
  current_setting('test.new_rt'), 'the audit log names the new RT');
select throws_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.new_rt')),
  'P0001', 'common.invalid_input', 'moving it again to the same RT is rejected');
select lives_ok(format($$select public.move_block_to_rt(%L, %L)$$, current_setting('test.block'), current_setting('test.old_rt')),
  'it can be moved back');

select * from finish();
rollback;
