begin;
set search_path = public, extensions;
select plan(9);

create function tests.my_move_in() returns date language sql stable security definer set search_path = ''
  as $$ select private.my_move_in() $$;
grant execute on function tests.my_move_in() to authenticated;

-- An estate with one unit whose occupant moved in mid-month (2026-12-18), no recorded owner.
insert into public.estates (id, name, slug, short_code) values
  ('15100000-0000-4000-8000-000000000001', 'Estate Masuk', 'masuk-151', 'MSK151');
insert into public.rts (id, estate_id, number) values ('15100000-0000-4000-8000-000000000011', '15100000-0000-4000-8000-000000000001', 1);
insert into public.blocks (id, estate_id, rt_id, code) values
  ('15100000-0000-4000-8000-000000000021', '15100000-0000-4000-8000-000000000001', '15100000-0000-4000-8000-000000000011', 'F');
insert into public.units (id, estate_id, block_id, rt_id, number, label) values
  ('15100000-0000-4000-8000-000000000031', '15100000-0000-4000-8000-000000000001', '15100000-0000-4000-8000-000000000021', '15100000-0000-4000-8000-000000000011', '20', 'F-20');
select set_config('test.warga', tests.create_user('warga151@masuk.test', '15100000-0000-4000-8000-000000000001')::text, true);
select tests.make_resident(current_setting('test.warga')::uuid, '15100000-0000-4000-8000-000000000031', 'verified', true);
update public.households set move_in_date = '2026-12-18' where unit_id = '15100000-0000-4000-8000-000000000031';

insert into public.bills (id, estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status) values
  ('15100000-0000-4000-8000-0000000000a1', '15100000-0000-4000-8000-000000000001', '15100000-0000-4000-8000-000000000031',
   '15100000-0000-4000-8000-000000000011', '15100000-0000-4000-8000-000000000021', 'ipl', '2026-11-01', 'IPL 11/2026', 150000, '2026-11-10', 'unpaid'),
  ('15100000-0000-4000-8000-0000000000a2', '15100000-0000-4000-8000-000000000001', '15100000-0000-4000-8000-000000000031',
   '15100000-0000-4000-8000-000000000011', '15100000-0000-4000-8000-000000000021', 'ipl', '2026-12-01', 'IPL 12/2026', 150000, '2026-12-10', 'unpaid'),
  ('15100000-0000-4000-8000-0000000000a3', '15100000-0000-4000-8000-000000000001', '15100000-0000-4000-8000-000000000031',
   '15100000-0000-4000-8000-000000000011', '15100000-0000-4000-8000-000000000021', 'ipl', '2027-01-01', 'IPL 01/2027', 150000, '2027-01-10', 'unpaid');

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(tests.my_move_in(), '2026-12-01'::date, 'the move-in date counts from the first of its month');
select is((select count(*)::int from public.bills where id = '15100000-0000-4000-8000-0000000000a2'), 1,
  'a mid-month occupant sees the bill of the month they moved in');
select is((select count(*)::int from public.bills where id = '15100000-0000-4000-8000-0000000000a3'), 1,
  'and the bills after it');
select is((select count(*)::int from public.bills where id = '15100000-0000-4000-8000-0000000000a1'), 0,
  'but not the previous occupant''s bill of an earlier month');
select is((select count(*)::int from public.bills where unit_id = '15100000-0000-4000-8000-000000000031'), 2,
  'two bills in total are visible');
select is((public.get_unit_balance('15100000-0000-4000-8000-000000000031') ->> 'unpaid_count')::int, 2,
  'the balance RPC counts the same two bills as unpaid');
select is((public.get_unit_balance('15100000-0000-4000-8000-000000000031') ->> 'unpaid_total')::bigint, 300000::bigint,
  'and sums them');
select tests.clear_auth();

-- No move-in date in the token (a user without a household) sees nothing of the unit.
select tests.authenticate_as(tests.create_user('lain151@masuk.test', '15100000-0000-4000-8000-000000000001'), 'aal1');
select is((select count(*)::int from public.bills), 0, 'an account with no household sees no bills');
select is(tests.my_move_in(), null::date, 'and has no move-in month');
select tests.clear_auth();

select * from finish();
rollback;
