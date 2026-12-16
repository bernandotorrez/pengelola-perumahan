begin;
set search_path = public, extensions;
select plan(35);

-- ketua_rw ...102, ketua_rt1 ...103, bendahara ...106, warga C-12 ...111; estate kir2.
insert into public.estates (id, name, slug, short_code)
values ('99000000-0000-4000-8000-000000000001', 'Estate 99', 'estate-99', 'E99');

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_c12 uuid := (select id from public.units where estate_id = v_estate and label = 'C-12');
  v_a1 uuid := (select id from public.units where estate_id = v_estate and label = 'A-1');
  v_a2 uuid := (select id from public.units where estate_id = v_estate and label = 'A-2');
  v_acc uuid := (select id from public.cash_accounts where estate_id = v_estate order by created_at limit 1);
  v_in uuid := (select id from public.cash_categories where estate_id = v_estate and direction = 'in' limit 1);
  v_out uuid := (select id from public.cash_categories where estate_id = v_estate and direction = 'out' limit 1);
begin
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.rt1', '11111111-1111-1111-1111-111111111103', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.acc', v_acc::text, true);

  -- three IPL bills in a period nothing else uses: unpaid, paid, pending verification
  insert into public.bills (estate_id, unit_id, bill_type, period, amount, due_date, status) values
    (v_estate, v_c12, 'ipl', '2031-01-01', 150000, '2031-01-10', 'unpaid'),
    (v_estate, v_a1, 'ipl', '2031-01-01', 150000, '2031-01-10', 'paid'),
    (v_estate, v_a2, 'ipl', '2031-01-01', 150000, '2031-01-10', 'pending_verification');

  -- cash: the summary is compared with its value before these rows exist
  perform set_config('test.cash_before', (
    select to_jsonb(s)::text from (
      select coalesce(sum(amount) filter (where status = 'posted' and direction = 'in'), 0)::bigint as in_total,
             coalesce(sum(amount) filter (where status = 'posted' and direction = 'out'), 0)::bigint as out_total,
             count(*) filter (where status = 'pending_approval')::bigint as pending_count
      from public.cash_transactions) s), true);
  insert into public.cash_transactions (estate_id, cash_account_id, category_id, direction, amount, trx_date, description, status) values
    (v_estate, v_acc, v_in, 'in', 100000, '2031-01-15', 'Uji masuk', 'posted'),
    (v_estate, v_acc, v_out, 'out', 40000, '2031-01-16', 'Uji keluar', 'posted'),
    (v_estate, v_acc, v_out, 'out', 5000, '2031-01-17', 'Uji menunggu', 'pending_approval');
end $$;

-- Privileges
select ok(
  not has_function_privilege('anon', 'public.list_resident_directory(uuid, text, text, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.get_resident_directory_summary()', 'execute')
  and not has_function_privilege('anon', 'public.get_bill_summary(date, text)', 'execute')
  and not has_function_privilege('anon', 'public.get_cash_tx_summary(uuid, text)', 'execute'),
  'anonymous callers cannot run the list RPCs'
);
select ok(
  has_function_privilege('authenticated', 'public.list_resident_directory(uuid, text, text, integer, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.get_resident_directory_summary()', 'execute')
  and has_function_privilege('authenticated', 'public.get_bill_summary(date, text)', 'execute')
  and has_function_privilege('authenticated', 'public.get_cash_tx_summary(uuid, text)', 'execute'),
  'signed-in users can run the list RPCs'
);

-- Resident directory, as ketua_rw
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal1');
select is(
  (select total_count from public.list_resident_directory(null, null, null, 2, 0) limit 1),
  (select count(*) from public.residents where is_active),
  'the first row carries the total number of matching residents'
);
select is(
  (select count(*)::int from public.list_resident_directory(null, null, null, 2, 0)),
  2,
  'a page holds at most the requested number of rows'
);

-- Walk every page of two and compare with one big call: no row twice, none missing
select set_config('test.walked', (
  select coalesce(string_agg(resident_id::text, ',' order by ord), '') from (
    select resident_id, row_number() over () as ord from (
      select * from public.list_resident_directory(null, null, null, 2, 0)
      union all select * from public.list_resident_directory(null, null, null, 2, 2)
      union all select * from public.list_resident_directory(null, null, null, 2, 4)
      union all select * from public.list_resident_directory(null, null, null, 2, 6)
    ) pages
  ) numbered), true);
select is(
  current_setting('test.walked'),
  (select string_agg(resident_id::text, ',' order by ord) from (
     select resident_id, row_number() over () as ord from public.list_resident_directory(null, null, null, 500, 0)) one),
  'paging in twos returns the same residents in the same order as one call'
);
select is(
  (select array_agg(full_name) from public.list_resident_directory(null, null, null, 500, 0)),
  (select array_agg(full_name order by full_name, resident_id) from public.list_resident_directory(null, null, null, 500, 0)),
  'rows are ordered by name then id'
);
select is(
  (select count(*)::int from public.list_resident_directory(null, 'verified', null, 500, 0)
   where household_status <> 'verified'),
  0,
  'the status filter only returns households with that status'
);
select ok(
  (select count(*) from public.list_resident_directory(null, 'verified', null, 500, 0))
  = (select count(*) from public.residents r join public.households h on h.id = r.household_id
     where r.is_active and h.status = 'verified'),
  'the status filter keeps every resident of those households'
);
select set_config('test.some_name', (select full_name from public.residents where is_active order by full_name limit 1), true);
select ok(
  exists (
    select 1 from public.list_resident_directory(null, null, lower(substr(current_setting('test.some_name'), 2, 4)), 500, 0)
    where full_name = current_setting('test.some_name')
  ),
  'searching part of a name, ignoring case, finds the resident'
);
select is(
  (select count(*)::int from public.list_resident_directory(null, null, '%', 500, 0)),
  0,
  'a percent sign in the search is matched literally'
);
select is(
  (select count(*)::int from public.list_resident_directory(null, null, '_', 500, 0)),
  0,
  'an underscore in the search is matched literally'
);
select ok(
  not exists (
    select 1 from public.list_resident_directory(null, null, 'c-12', 500, 0)
    where unit_label not ilike '%c-12%' and full_name not ilike '%c-12%'
  )
  and (select count(*) from public.list_resident_directory(null, null, 'c-12', 500, 0))
    = (select count(*) from public.residents r join public.households h on h.id = r.household_id
       join public.units u on u.id = h.unit_id where r.is_active and u.label = 'C-12'),
  'searching a house label finds the people living there'
);
select set_config('test.some_rt', (select rt_id::text from public.residents where is_active limit 1), true);
select ok(
  (select count(*) from public.list_resident_directory(current_setting('test.some_rt')::uuid, null, null, 500, 0)) > 0
  and not exists (
    select 1 from public.list_resident_directory(current_setting('test.some_rt')::uuid, null, null, 500, 0)
    where rt_id <> current_setting('test.some_rt')::uuid
  ),
  'the RT filter only returns residents of that RT'
);
select is(
  (select count(*)::int from public.list_resident_directory(null, null, null, 0, 0)),
  1,
  'a limit below one is treated as one'
);
select is(
  (select count(*)::int from public.list_resident_directory(null, null, null, 9999, 0)),
  (select least(count(*), 500)::int from public.residents where is_active),
  'a limit above 500 is capped at 500'
);
select is(
  (select jsonb_build_array(residents, households >= verified + pending) from (
     select (s ->> 'residents')::int as residents, (s ->> 'households')::int as households,
            (s ->> 'verified')::int as verified, (s ->> 'pending')::int as pending
     from (select public.get_resident_directory_summary() as s) x) y),
  jsonb_build_array((select count(*)::int from public.residents where is_active), true),
  'the summary counts residents, and verified plus pending households never exceed all households'
);
select is(
  (select (public.get_resident_directory_summary() ->> 'households')::int),
  (select count(distinct household_id)::int from public.residents where is_active),
  'the summary counts distinct households'
);
select tests.clear_auth();

-- Scope follows RLS
select tests.authenticate_as(current_setting('test.rt1')::uuid, 'aal1');
select ok(
  (select count(*) from public.list_resident_directory(null, null, null, 500, 0))
    = (select count(*) from public.residents where is_active)
  and (select count(distinct rt_id) from public.list_resident_directory(null, null, null, 500, 0)) <= 1,
  'a ketua_rt only gets the residents of their own RT'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select count(*)::int from public.list_resident_directory(null, null, null, 500, 0)),
  (select count(*)::int from public.residents where is_active),
  'a resident only gets the rows their own access already allows'
);
select tests.clear_auth();
select set_config('test.other', tests.create_user('rw99@kir2.test', '99000000-0000-4000-8000-000000000001', array['ketua_rw']::public.app_role[])::text, true);
select tests.authenticate_as(current_setting('test.other')::uuid, 'aal1');
select is(
  (select count(*)::int from public.list_resident_directory(null, null, null, 500, 0)),
  0,
  'another estate sees none of these residents'
);
select is((select (public.get_resident_directory_summary() ->> 'residents')::int), 0, 'another estate gets an empty summary');
select tests.clear_auth();

-- Bill summary
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  public.get_bill_summary('2031-01-01', null),
  '{"total": 3, "paid": 1, "unpaid_amount": 150000, "pending": 1}'::jsonb,
  'the bill summary counts a period: total, paid, unpaid amount and pending'
);
select is(
  public.get_bill_summary('2031-01-01', 'paid'),
  '{"total": 1, "paid": 1, "unpaid_amount": 0, "pending": 0}'::jsonb,
  'the bill summary follows the status filter'
);
select is(
  public.get_bill_summary('2031-01-01', 'unpaid'),
  '{"total": 1, "paid": 0, "unpaid_amount": 150000, "pending": 0}'::jsonb,
  'the unpaid amount sums only unpaid bills'
);
select is(
  public.get_bill_summary('2031-02-01', null),
  '{"total": 0, "paid": 0, "unpaid_amount": 0, "pending": 0}'::jsonb,
  'a period without bills gives zeros'
);
select is(
  (public.get_bill_summary(null, null) ->> 'total')::int,
  (select count(*)::int from public.bills),
  'with no filter the summary counts every visible bill'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (public.get_bill_summary('2031-01-01', null) ->> 'total')::int,
  (select count(*)::int from public.bills where period = '2031-01-01'),
  'a resident only gets the summary of the bills they can see'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.other')::uuid, 'aal1');
select is(
  (public.get_bill_summary('2031-01-01', null) ->> 'total')::int,
  0,
  'another estate sees none of these bills'
);
select tests.clear_auth();

-- Cash summary
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  (public.get_cash_tx_summary(null, null) ->> 'in_total')::bigint,
  (current_setting('test.cash_before')::jsonb ->> 'in_total')::bigint + 100000,
  'posted money in is added to the cash summary'
);
select is(
  (public.get_cash_tx_summary(null, null) ->> 'out_total')::bigint,
  (current_setting('test.cash_before')::jsonb ->> 'out_total')::bigint + 40000,
  'posted money out is added, pending approval is not'
);
select is(
  (public.get_cash_tx_summary(null, null) ->> 'pending_count')::bigint,
  (current_setting('test.cash_before')::jsonb ->> 'pending_count')::bigint + 1,
  'transactions waiting for approval are counted'
);
select is(
  (public.get_cash_tx_summary(null, 'pending_approval') ->> 'in_total')::bigint
  + (public.get_cash_tx_summary(null, 'pending_approval') ->> 'out_total')::bigint,
  0::bigint,
  'with the pending filter no posted money is summed'
);
select ok(
  (public.get_cash_tx_summary(current_setting('test.acc')::uuid, null) ->> 'in_total')::bigint >= 100000
  and (public.get_cash_tx_summary(gen_random_uuid(), null) ->> 'in_total')::bigint = 0,
  'the account filter limits the summary to that account'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  public.get_cash_tx_summary(null, null),
  '{"in_total": 0, "out_total": 0, "pending_count": 0}'::jsonb,
  'a resident gets an empty cash summary'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.other')::uuid, 'aal1');
select is(
  (public.get_cash_tx_summary(null, null) ->> 'in_total')::bigint,
  0::bigint,
  'another estate sees none of this estate''s cash'
);
select tests.clear_auth();

select * from finish();
rollback;
