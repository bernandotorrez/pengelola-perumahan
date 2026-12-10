begin;
set search_path = public, extensions;
select plan(9);

select has_table('public', 'units', 'units exists');
select has_table('public', 'households', 'households exists');
select has_table('public', 'residents', 'residents exists');

-- Trigger fill: label & rt_id from block
insert into public.estates (id, name, slug, short_code)
values ('00000000-0000-0000-0000-0000000000e1', 'KIR 2', 'kir2-test', 'KIR2T');
insert into public.rts (id, estate_id, number)
values ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000e1', 3);
insert into public.blocks (id, estate_id, rt_id, code)
values ('00000000-0000-0000-0000-0000000000bc', '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a3', 'C');
insert into public.units (estate_id, block_id, number, rt_id, label)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000bc', '12',
  '00000000-0000-0000-0000-0000000000a3', 'x');

select is(
  (select label from public.units where estate_id = '00000000-0000-0000-0000-0000000000e1' and number = '12'),
  'C-12',
  'label filled by trigger'
);

-- ketua_rt requires rt_id
select throws_ok(
  $$ insert into public.user_roles(estate_id, user_id, role) values ('00000000-0000-0000-0000-0000000000e1', gen_random_uuid(), 'ketua_rt') $$,
  '23514',
  null,
  'ketua_rt requires rt_id'
);

-- Privilege checks
select ok(not has_table_privilege('anon', 'public.units', 'select'), 'anon has no select on units');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'), 'private schema closed to authenticated');

-- residents_one_head_uidx rejects two active heads
insert into public.households (id, estate_id, unit_id, occupancy)
values (
  '00000000-0000-0000-0000-0000000000f1',
  '00000000-0000-0000-0000-0000000000e1',
  (select id from public.units where estate_id = '00000000-0000-0000-0000-0000000000e1' and number = '12'),
  'owner'
);
insert into public.residents (estate_id, household_id, unit_id, rt_id, full_name, relationship)
values (
  '00000000-0000-0000-0000-0000000000e1',
  '00000000-0000-0000-0000-0000000000f1',
  (select id from public.units where estate_id = '00000000-0000-0000-0000-0000000000e1' and number = '12'),
  '00000000-0000-0000-0000-0000000000a3',
  'Kepala Satu',
  'head'
);
select throws_ok(
  $$
    insert into public.residents (estate_id, household_id, unit_id, rt_id, full_name, relationship)
    values (
      '00000000-0000-0000-0000-0000000000e1',
      '00000000-0000-0000-0000-0000000000f1',
      (select id from public.units where estate_id = '00000000-0000-0000-0000-0000000000e1' and number = '12'),
      '00000000-0000-0000-0000-0000000000a3',
      'Kepala Dua',
      'head'
    )
  $$,
  '23505',
  null,
  'residents_one_head_uidx rejects duplicate active head'
);

-- prevent_delete on audit_logs
insert into public.audit_logs (action, table_name) values ('test', 'units');
select throws_ok(
  $$ delete from public.audit_logs where action = 'test' $$,
  'P0001',
  'delete_not_allowed',
  'audit_logs cannot be deleted'
);

select * from finish();
rollback;
