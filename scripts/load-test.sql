-- Light load test (T4.10). Run through scripts/load-test.mjs against a LOCAL database only.
--
-- Everything happens inside one transaction that always ends in ROLLBACK: a dedicated synthetic
-- estate (500 units, 2,500 residents with accounts, 60 months of bills, 100,000 visitor logs) is
-- built, measured and discarded. Nothing is committed, so the seeded estate stays untouched.
--
-- Multi-estate mode (T5.04): `node scripts/load-test.mjs` passes -v estates=N (ESTATES=30 in the environment).
-- With N > 1 the script also builds N-1 more synthetic estates (500 units, 12 months of bills, visitor logs) inside
-- the same rolled-back transaction and measures what a growing platform costs: the same representative queries
-- before and after the other estates exist, the RLS overhead, the monthly bill run for every estate, and the
-- estate-looping crons.
--
-- Output: lines prefixed "RESULT|scenario|metric|value|detail" that the wrapper turns into a table.

\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
\if :{?estates}
\else
\set estates 1
\endif

begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';
select set_config('lt.estates', :'estates', true);

create temp table lt_results (seq serial, scenario text, metric text, value numeric, detail text);

create function pg_temp.note(p_scenario text, p_metric text, p_value numeric, p_detail text default '')
returns void language sql as $$
  insert into lt_results (scenario, metric, value, detail) values (p_scenario, p_metric, round(p_value, 2), p_detail)
$$;

create function pg_temp.ms_since(p_start timestamptz) returns numeric language sql as $$
  select extract(epoch from (clock_timestamp() - p_start)) * 1000
$$;

create function pg_temp.bench_query(p_scenario text, p_label text, p_sql text, p_iterations int, p_user uuid,
  p_aal text default 'aal1', p_role text default 'authenticated')
returns numeric language plpgsql as $$
declare
  v_claims jsonb;
  v_times numeric[] := '{}';
  v_t timestamptz;
  i int;
  v_plan jsonb;
  v_rows bigint;
  v_p50 numeric;
begin
  if p_role = 'authenticated' then
    v_claims := private.custom_access_token_hook(jsonb_build_object('user_id', p_user::text,
      'claims', jsonb_build_object('sub', p_user::text, 'role', 'authenticated', 'aal', p_aal))) -> 'claims';
    perform set_config('request.jwt.claims', v_claims::text, true);
    perform set_config('request.jwt.claim.sub', p_user::text, true);
  end if;
  -- 'service_role' bypasses RLS: the same statement without policy evaluation, to isolate the RLS overhead.
  execute format('set local role %I', p_role);
  for i in 0..p_iterations loop
    v_t := clock_timestamp();
    -- the length() filter forces every column (including a function result) to be computed
    execute 'select count(*) from (' || p_sql || ') q where length(q::text) >= 0' into v_rows;
    if i > 0 then v_times := v_times || pg_temp.ms_since(v_t); end if;
  end loop;
  execute 'explain (analyze, format json) ' || p_sql into v_plan;
  execute 'reset role';
  -- Back to the cron/service context (no JWT) so later steps see auth.uid() = null like the real jobs do.
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  v_p50 := (select percentile_cont(0.5) within group (order by x) from unnest(v_times) x)::numeric;
  perform pg_temp.note(p_scenario, p_label || ' p50 (ms)', v_p50, v_rows || ' rows, ' || p_iterations || ' runs');
  perform pg_temp.note(p_scenario, p_label || ' p95 (ms)', (select percentile_cont(0.95) within group (order by x) from unnest(v_times) x)::numeric);
  perform pg_temp.note(p_scenario, p_label || ' max (ms)', (select max(x) from unnest(v_times) x));
  perform pg_temp.note(p_scenario, p_label || ' EXPLAIN execution (ms)', (v_plan -> 0 ->> 'Execution Time')::numeric,
    'planning ' || round((v_plan -> 0 ->> 'Planning Time')::numeric, 2) || ' ms');
  return v_p50;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 1. Synthetic estate: 5 RT, 20 blocks, 500 units, 500 households, 2,500 residents with accounts
-- ---------------------------------------------------------------------------------------------
do $$
declare
  v_t timestamptz := clock_timestamp();
  v_estate uuid := gen_random_uuid();
begin
  perform set_config('lt.estate', v_estate::text, true);

  insert into public.estates (id, name, slug, short_code) values (v_estate, 'Load Test Estate', 'load-test', 'LOADT');
  insert into public.estate_settings (estate_id) values (v_estate) on conflict do nothing;
  insert into public.billing_rates (estate_id, bill_type, amount, effective_from)
    values (v_estate, 'ipl', 150000, '2020-01-01');

  insert into public.rts (estate_id, number) select v_estate, n from generate_series(1, 5) n;
  insert into public.blocks (estate_id, rt_id, code, sort_order)
    select v_estate, r.id, 'L' || lpad(((r.number - 1) * 4 + b)::text, 2, '0'), ((r.number - 1) * 4 + b)
    from public.rts r cross join generate_series(1, 4) b where r.estate_id = v_estate;
  insert into public.units (estate_id, block_id, rt_id, number, label, is_billable)
    select v_estate, b.id, b.rt_id, n::text, '', true
    from public.blocks b cross join generate_series(1, 25) n where b.estate_id = v_estate;

  -- 2,500 auth users (the profiles trigger creates a profile for each) + 1 treasurer.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new,
    email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token,
    created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'load-test-' || n || '@loadtest.invalid', '', now(), '{"provider":"email","providers":["email"]}',
    jsonb_build_object('full_name', 'Warga Uji Beban ' || n), '', '', '', '', '', '', '', '', now(), now()
  from generate_series(1, 2501) n;

  create temp table lt_users as
    select id, row_number() over (order by email) as n from auth.users where email like 'load-test-%@loadtest.invalid';
  update public.profiles set estate_id = v_estate where id in (select id from lt_users);

  create temp table lt_units as
    select id, rt_id, block_id, row_number() over (order by id) as n from public.units where estate_id = v_estate;

  insert into public.households (estate_id, unit_id, rt_id, status, occupancy, move_in_date, verified_at)
    select v_estate, id, rt_id, 'verified', 'owner', '2020-01-01', now() from lt_units;

  -- user n (1..2500) lives in unit ((n - 1) % 500) + 1; the first user of each unit is the head.
  insert into public.residents (estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, is_active)
    select v_estate, h.id, u.id, u.rt_id, lu.id, 'Warga Uji Beban ' || lu.n,
      case when lu.n <= 500 then 'head'::public.relationship else 'child'::public.relationship end, true
    from lt_users lu
    join lt_units u on u.n = ((lu.n - 1) % 500) + 1
    join public.households h on h.unit_id = u.id
    where lu.n <= 2500;
  update public.households h set head_resident_id = r.id
    from public.residents r where r.household_id = h.id and r.relationship = 'head' and h.estate_id = v_estate;

  insert into public.user_roles (estate_id, user_id, role) select v_estate, id, 'bendahara' from lt_users where n = 2501;
  update public.profiles set estate_id = v_estate where id = (select id from lt_users where n = 2501);

  perform pg_temp.note('setup', 'synthetic estate (500 units, 2,500 residents)', pg_temp.ms_since(v_t));
end $$;

-- ---------------------------------------------------------------------------------------------
-- 2. 60 months of history: ~30,000 bills (+ payments/allocations) and 100,000 visitor logs
-- ---------------------------------------------------------------------------------------------
do $$
declare
  v_t timestamptz := clock_timestamp();
  v_estate uuid := current_setting('lt.estate')::uuid;
begin
  insert into public.bills (estate_id, unit_id, bill_type, period, description, amount, due_date, status, paid_at)
    select v_estate, u.id, 'ipl', m::date, 'IPL ' || to_char(m, 'MM/YYYY'), 150000, (m + interval '9 days')::date,
      case when h < 88 then 'paid' when h < 93 then 'pending_verification' else 'unpaid' end::public.bill_status,
      case when h < 88 then m + interval '12 days' end
    from lt_units u
    cross join generate_series('2021-12-01'::date, '2026-11-01'::date, interval '1 month') m
    cross join lateral (select abs(hashtext(u.id::text || m::text)) % 100 as h) x;
  perform pg_temp.note('setup', 'bills inserted (rows)', (select count(*) from public.bills where estate_id = v_estate));

  create temp table lt_payments as
    select gen_random_uuid() as id, b.id as bill_id, b.unit_id, b.rt_id, b.amount, b.paid_at
    from public.bills b where b.estate_id = v_estate and b.status = 'paid';
  insert into public.payments (id, estate_id, unit_id, rt_id, method, amount, proof_paths, status, created_at)
    select id, v_estate, unit_id, rt_id, 'transfer', amount, array['loadtest/proof.jpg'], 'pending', paid_at from lt_payments;
  insert into public.payment_allocations (estate_id, payment_id, bill_id, amount)
    select v_estate, id, bill_id, amount from lt_payments;
  perform pg_temp.note('setup', 'payments inserted (rows)', (select count(*) from lt_payments));

  insert into public.visitor_logs (estate_id, unit_id, rt_id, visitor_type, status, check_in_at, check_out_at, created_at)
    select v_estate, u.id, u.rt_id, 'guest', 'checked_out', g.ts, g.ts + interval '1 hour', g.ts
    from (select i, now() - random() * interval '1825 days' as ts from generate_series(1, 100000) i) g
    join lt_units u on u.n = (g.i % 500) + 1;
  perform pg_temp.note('setup', 'visitor logs inserted (rows)', (select count(*) from public.visitor_logs where estate_id = v_estate));

  analyze public.bills;
  analyze public.payments;
  analyze public.payment_allocations;
  analyze public.visitor_logs;
  analyze public.residents;
  analyze public.units;
  analyze public.notifications;
  perform pg_temp.note('setup', 'history load + analyze (ms)', pg_temp.ms_since(v_t));
end $$;

-- ---------------------------------------------------------------------------------------------
-- 2b. Multi-estate mode: baseline with ONE estate, then N-1 more estates of the same shape
-- ---------------------------------------------------------------------------------------------
create function pg_temp.representative_queries(p_scenario text, p_runs int) returns void language plpgsql as $$
declare
  v_estate uuid := current_setting('lt.estate')::uuid;
  v_treasurer uuid := (select id from lt_users where n = 2501);
  v_resident uuid := (select id from lt_users where n = 1);
  v_unit uuid := (select r.unit_id from public.residents r where r.user_id = (select id from lt_users where n = 1));
begin
  perform pg_temp.bench_query(p_scenario, 'compliance dashboard (one estate)',
    $q$ select public.get_compliance_dashboard('2026-11-01') $q$, p_runs, v_treasurer, 'aal2');
  perform pg_temp.bench_query(p_scenario, 'resident bill list (own unit, 20 newest)',
    format($q$ select * from public.bills where unit_id = %L order by due_date desc, id desc limit 20 $q$, v_unit),
    p_runs, v_resident);
  perform pg_temp.bench_query(p_scenario, 'treasurer open bills list (estate, 20)',
    format($q$ select * from public.bills where estate_id = %L and status in ('unpaid','pending_verification') order by due_date asc, id limit 20 $q$, v_estate),
    p_runs, v_treasurer, 'aal2');
end $$;

do $$
begin
  if current_setting('lt.estates')::int > 1 then
    perform pg_temp.representative_queries('estates_baseline', 30);
  end if;
end $$;

do $$
declare
  v_t timestamptz := clock_timestamp();
  v_n integer := current_setting('lt.estates')::integer;
begin
  if v_n <= 1 then return; end if;

  create temp table lt_extra as
    select gen_random_uuid() as id, n from generate_series(2, v_n) n;

  insert into public.estates (id, name, slug, short_code)
    select id, 'Load Test Estate ' || n, 'load-test-' || n, 'LOADX' || lpad(n::text, 3, '0') from lt_extra;
  -- Same defaults every new estate gets (settings, 17 cash categories, 8 folders; the trigger adds security shifts).
  perform private.seed_estate_defaults(id) from lt_extra;
  insert into public.billing_rates (estate_id, bill_type, amount, effective_from)
    select id, 'ipl', 150000, '2020-01-01' from lt_extra;

  insert into public.rts (estate_id, number) select x.id, r from lt_extra x cross join generate_series(1, 5) r;
  insert into public.blocks (estate_id, rt_id, code, sort_order)
    select r.estate_id, r.id, 'L' || lpad(((r.number - 1) * 4 + b)::text, 2, '0'), ((r.number - 1) * 4 + b)
    from public.rts r join lt_extra x on x.id = r.estate_id cross join generate_series(1, 4) b;
  insert into public.units (estate_id, block_id, rt_id, number, label, is_billable)
    select b.estate_id, b.id, b.rt_id, u::text, '', true
    from public.blocks b join lt_extra x on x.id = b.estate_id cross join generate_series(1, 25) u;
  create temp table lt_extra_units as
    select u.id, u.estate_id, u.rt_id, u.block_id, row_number() over (partition by u.estate_id order by u.id) as n
    from public.units u join lt_extra x on x.id = u.estate_id;
  perform pg_temp.note('multi_setup', 'extra estates created', v_n - 1, (select count(*) from lt_extra_units) || ' units');

  -- One resident account per unit (heads) plus one resident without an account.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new,
    email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token,
    created_at, updated_at)
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
    'load-test-x-' || row_number() over () || '@loadtest.invalid', '', now(), '{"provider":"email","providers":["email"]}',
    jsonb_build_object('full_name', 'Warga Uji Beban X'), '', '', '', '', '', '', '', '', now(), now()
  from lt_extra_units;
  create temp table lt_extra_users as
    select id, row_number() over (order by email) as n from auth.users where email like 'load-test-x-%@loadtest.invalid';
  create temp table lt_extra_map as
    select u.id as unit_id, u.estate_id, u.rt_id, lu.id as user_id
    from (select *, row_number() over (order by estate_id, n) as g from lt_extra_units) u
    join lt_extra_users lu on lu.n = u.g;
  update public.profiles p set estate_id = m.estate_id from lt_extra_map m where p.id = m.user_id;
  insert into public.households (estate_id, unit_id, rt_id, status, occupancy, move_in_date, verified_at)
    select estate_id, unit_id, rt_id, 'verified', 'owner', '2020-01-01', now() from lt_extra_map;
  insert into public.residents (estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, is_active)
    select m.estate_id, h.id, m.unit_id, m.rt_id, m.user_id, 'Warga Uji Beban X', 'head', true
    from lt_extra_map m join public.households h on h.unit_id = m.unit_id;
  insert into public.residents (estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, is_active)
    select m.estate_id, h.id, m.unit_id, m.rt_id, null, 'Anggota Uji Beban X', 'child', true
    from lt_extra_map m join public.households h on h.unit_id = m.unit_id;
  update public.households h set head_resident_id = r.id
    from public.residents r where r.household_id = h.id and r.relationship = 'head'
      and h.estate_id in (select id from lt_extra);

  -- 12 months of bills and 5,000 visitor logs per extra estate.
  insert into public.bills (estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status, paid_at)
    select u.estate_id, u.id, u.rt_id, u.block_id, 'ipl', m::date, 'IPL ' || to_char(m, 'MM/YYYY'), 150000,
      (m + interval '9 days')::date,
      case when h < 88 then 'paid' when h < 93 then 'pending_verification' else 'unpaid' end::public.bill_status,
      case when h < 88 then m + interval '12 days' end
    from lt_extra_units u
    cross join generate_series('2025-12-01'::date, '2026-11-01'::date, interval '1 month') m
    cross join lateral (select abs(hashtext(u.id::text || m::text)) % 100 as h) x;
  insert into public.visitor_logs (estate_id, unit_id, rt_id, visitor_type, status, check_in_at, check_out_at, created_at)
    select u.estate_id, u.id, u.rt_id, 'guest', 'checked_out', g.ts, g.ts + interval '1 hour', g.ts
    from lt_extra x
    cross join lateral (select i, now() - random() * interval '365 days' as ts from generate_series(1, 5000) i) g
    join lt_extra_units u on u.estate_id = x.id and u.n = (g.i % 500) + 1;

  analyze public.estates; analyze public.units; analyze public.households; analyze public.residents;
  analyze public.bills; analyze public.visitor_logs; analyze public.profiles; analyze public.cash_categories;
  perform pg_temp.note('multi_setup', 'extra estates + history (ms)', pg_temp.ms_since(v_t),
    (select count(*) from public.bills where estate_id in (select id from lt_extra)) || ' bills, ' ||
    (select count(*) from public.visitor_logs where estate_id in (select id from lt_extra)) || ' visitor logs, ' ||
    (select count(*) from public.residents where estate_id in (select id from lt_extra)) || ' residents');
  perform pg_temp.note('multi_setup', 'estates in database', (select count(*) from public.estates));
end $$;

do $$
begin
  if current_setting('lt.estates')::int > 1 then
    perform pg_temp.representative_queries('estates_n', 30);
  end if;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 3. Monthly billing: generate_monthly_bills for 500 units (cron path) incl. the notification fan-out
-- ---------------------------------------------------------------------------------------------
do $$
declare
  v_t timestamptz := clock_timestamp();
  v_estate uuid := current_setting('lt.estate')::uuid;
  v_generated integer;
  v_notifications integer;
begin
  v_generated := public.generate_monthly_bills(v_estate, '2026-12-01');
  select count(*) into v_notifications from public.notifications where estate_id = v_estate and category = 'billing';
  perform pg_temp.note('bills_500', 'generate_monthly_bills total (ms)', pg_temp.ms_since(v_t),
    v_generated || ' bills, ' || v_notifications || ' billing notifications');
  perform pg_temp.note('bills_500', 'bills created', v_generated);
  perform pg_temp.note('bills_500', 'notifications created by billing', v_notifications);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 4. Announcement fan-out to 2,500 users (the path used by publish_due_announcements)
-- ---------------------------------------------------------------------------------------------
do $$
declare
  v_estate uuid := current_setting('lt.estate')::uuid;
  v_author uuid := (select id from lt_users where n = 2501);
  v_ann public.announcements;
  v_uids uuid[];
  v_t timestamptz;
  v_resolve numeric;
  v_notify numeric;
  v_count integer;
begin
  insert into public.announcements (estate_id, author_id, title, body_md, audience_type, send_push, status, published_at)
  values (v_estate, v_author, 'Pengumuman uji beban', 'Isi pengumuman uji beban.', 'all', true, 'published', now())
  returning * into v_ann;

  v_t := clock_timestamp();
  v_uids := private.resolve_announcement_user_ids(v_ann);
  v_resolve := pg_temp.ms_since(v_t);

  v_t := clock_timestamp();
  v_count := private.notify_users(v_estate, v_uids, 'announcement', v_ann.title, 'Isi pengumuman uji beban.',
    '/info/' || v_ann.id::text, jsonb_build_object('announcement_id', v_ann.id), 'normal', true);
  v_notify := pg_temp.ms_since(v_t);

  perform pg_temp.note('fanout_2500', 'resolve audience (ms)', v_resolve, cardinality(v_uids) || ' users');
  perform pg_temp.note('fanout_2500', 'notify_users insert (ms)', v_notify, v_count || ' notifications');
  perform pg_temp.note('fanout_2500', 'total (ms)', v_resolve + v_notify);
  perform pg_temp.note('fanout_2500', 'notifications created', v_count);
end $$;

-- ---------------------------------------------------------------------------------------------
-- 5. Reads on 5 years of data: compliance dashboard + paginated lists (NFR-02: p95 <= 100 ms)
-- ---------------------------------------------------------------------------------------------


do $$
declare
  v_estate uuid := current_setting('lt.estate')::uuid;
  v_treasurer uuid := (select id from lt_users where n = 2501);
  v_resident uuid := (select id from lt_users where n = 1);
  v_unit uuid := (select r.unit_id from public.residents r where r.user_id = (select id from lt_users where n = 1));
begin
  -- The dashboard needs a fresh treasurer role (has_role) and an aal2 session like in the app.
  perform pg_temp.bench_query('dashboard_5y', 'get_compliance_dashboard current month',
    $q$ select public.get_compliance_dashboard('2026-12-01') $q$, 30, v_treasurer, 'aal2');
  perform pg_temp.bench_query('dashboard_5y', 'get_compliance_dashboard 3 years ago',
    $q$ select public.get_compliance_dashboard('2023-12-01') $q$, 30, v_treasurer, 'aal2');

  -- Lists as the app issues them (default 20 rows, cursor on a stable order), through RLS.
  perform pg_temp.bench_query('lists_nfr02', 'resident bill list (own unit, 20 newest)',
    format($q$ select * from public.bills where unit_id = %L order by due_date desc, id desc limit 20 $q$, v_unit),
    30, v_resident);
  perform pg_temp.bench_query('lists_nfr02', 'treasurer open bills list (estate, 20)',
    format($q$ select * from public.bills where estate_id = %L and status in ('unpaid','pending_verification') order by due_date asc, id limit 20 $q$, v_estate),
    30, v_treasurer, 'aal2');
  perform pg_temp.bench_query('lists_nfr02', 'treasurer bills by period+status (RT 1, 20)',
    format($q$ select * from public.bills where estate_id = %L and period = '2026-06-01' and status = 'paid' order by id limit 20 $q$, v_estate),
    30, v_treasurer, 'aal2');
  perform pg_temp.bench_query('lists_nfr02', 'resident notifications (20 newest)',
    $q$ select * from public.notifications where user_id = (select auth.uid()) order by created_at desc, id desc limit 20 $q$,
    30, v_resident);

  -- Visitor history is read by security / RW staff; give the synthetic treasurer a security role for it.
  insert into public.user_roles (estate_id, user_id, role) values (v_estate, v_treasurer, 'koordinator_security');
  perform pg_temp.bench_query('lists_nfr02', 'visitor log history (estate, 20 newest)',
    format($q$ select * from public.visitor_logs where estate_id = %L order by created_at desc, id desc limit 20 $q$, v_estate),
    30, v_treasurer, 'aal2');
  perform pg_temp.bench_query('lists_nfr02', 'visitor log history (one unit, 20 newest)',
    format($q$ select * from public.visitor_logs where estate_id = %L and unit_id = %L order by created_at desc limit 20 $q$, v_estate, v_unit),
    30, v_treasurer, 'aal2');
end $$;

-- ---------------------------------------------------------------------------------------------
-- 6. Multi-estate mode: crons that walk every estate, and what RLS costs
-- ---------------------------------------------------------------------------------------------
do $$
declare
  v_n integer := current_setting('lt.estates')::integer;
  v_estate record;
  v_t timestamptz;
  v_total timestamptz := clock_timestamp();
  v_one numeric;
  v_times numeric[] := '{}';
  v_generated integer := 0;
  v_part integer;
  v_failed integer := 0;
  v_err text;
  v_ms numeric;
begin
  if v_n <= 1 then return; end if;

  -- Day-1 run of private.cron_generate_monthly_bills for the extra estates, with the same per-estate savepoint.
  for v_estate in select id from lt_extra order by id loop
    v_t := clock_timestamp();
    begin
      v_part := public.generate_monthly_bills(v_estate.id, '2026-12-01');
      v_generated := v_generated + v_part;
    exception when others then
      v_failed := v_failed + 1;
      v_err := sqlerrm;
    end;
    v_times := v_times || pg_temp.ms_since(v_t);
  end loop;
  perform pg_temp.note('multi_bills', 'monthly bills, ' || (v_n - 1) || ' extra estates, total (ms)', pg_temp.ms_since(v_total),
    v_generated || ' bills, ' || v_failed || ' failed' || coalesce(' (' || v_err || ')', ''));
  perform pg_temp.note('multi_bills', 'per estate p50 (ms)', (select percentile_cont(0.5) within group (order by x) from unnest(v_times) x)::numeric);
  perform pg_temp.note('multi_bills', 'per estate max (ms)', (select max(x) from unnest(v_times) x));
  perform pg_temp.note('multi_bills', 'notifications after the run (all estates)',
    (select count(*) from public.notifications where category = 'billing'));

  -- Reminders: Dec bills are due on the 10th, so 2026-12-07 is the "H-3" run for every estate.
  v_t := clock_timestamp();
  v_part := private.run_billing_reminders('2026-12-07');
  perform pg_temp.note('multi_cron', 'run_billing_reminders H-3, all ' || v_n || ' estates (ms)', pg_temp.ms_since(v_t), v_part || ' notifications');

  v_t := clock_timestamp();
  v_part := private.run_security_alerts();
  perform pg_temp.note('multi_cron', 'run_security_alerts (every 30 min), all ' || v_n || ' estates (ms)', pg_temp.ms_since(v_t), v_part || ' alerts sent');

  v_t := clock_timestamp();
  perform private.visitor_housekeeping();
  perform pg_temp.note('multi_cron', 'visitor_housekeeping (every 5 min), all ' || v_n || ' estates (ms)', pg_temp.ms_since(v_t));

  v_t := clock_timestamp();
  v_part := private.anonymize_visitor_logs(now());
  perform pg_temp.note('multi_cron', 'anonymize_visitor_logs (monthly), all ' || v_n || ' estates (ms)', pg_temp.ms_since(v_t), v_part || ' logs anonymised');

  v_t := clock_timestamp();
  perform private.run_vendor_contract_reminders();
  perform private.run_maintenance_schedule_tickets();
  perform pg_temp.note('multi_cron', 'vendor + maintenance row jobs (ms)', pg_temp.ms_since(v_t));
  perform pg_temp.note('multi_cron', 'estate failures logged', (select count(*) from public.job_runs where estate_id is not null and status = 'failed'));
end $$;

-- RLS overhead: identical statements as an authenticated user (policies evaluated) and as service_role (bypass).
do $$
declare
  v_n integer := current_setting('lt.estates')::integer;
  v_estate uuid := current_setting('lt.estate')::uuid;
  v_treasurer uuid := (select id from lt_users where n = 2501);
  v_resident uuid := (select id from lt_users where n = 1);
  v_unit uuid := (select r.unit_id from public.residents r where r.user_id = (select id from lt_users where n = 1));
  v_rls numeric;
  v_plain numeric;
  v_sql text;
begin
  v_sql := format($q$ select * from public.bills where unit_id = %L order by due_date desc, id desc limit 20 $q$, v_unit);
  v_rls := pg_temp.bench_query('rls_cost', 'resident bill list WITH RLS', v_sql, 50, v_resident);
  v_plain := pg_temp.bench_query('rls_cost', 'resident bill list without RLS (service_role)', v_sql, 50, v_resident, 'aal1', 'service_role');
  perform pg_temp.note('rls_cost', 'resident bill list RLS / no-RLS ratio (x)', v_rls / nullif(v_plain, 0), v_n || ' estates');

  v_sql := format($q$ select * from public.bills where estate_id = %L and status in ('unpaid','pending_verification') order by due_date asc, id limit 20 $q$, v_estate);
  v_rls := pg_temp.bench_query('rls_cost', 'treasurer open bills WITH RLS', v_sql, 50, v_treasurer, 'aal2');
  v_plain := pg_temp.bench_query('rls_cost', 'treasurer open bills without RLS (service_role)', v_sql, 50, v_treasurer, 'aal2', 'service_role');
  perform pg_temp.note('rls_cost', 'treasurer open bills RLS / no-RLS ratio (x)', v_rls / nullif(v_plain, 0), v_n || ' estates');
end $$;

-- Tenant tables without an estate_id-leading index: the biggest one (payment_allocations, one row per paid
-- bill) read the way the app reads it. The others are empty in this data set; see docs/runbooks/uji-beban.md for
-- the reasoning per table.
do $$
declare
  v_resident uuid := (select id from lt_users where n = 1);
  v_unit uuid := (select r.unit_id from public.residents r where r.user_id = (select id from lt_users where n = 1));
  v_claims jsonb;
  v_sql text;
  v_plan jsonb;
begin
  v_sql := format($q$ select pa.* from public.payment_allocations pa join public.bills b on b.id = pa.bill_id where b.unit_id = %L $q$, v_unit);
  perform pg_temp.bench_query('tenant_tables', 'payment_allocations of own unit (RLS)', v_sql, 30, v_resident);
  v_claims := private.custom_access_token_hook(jsonb_build_object('user_id', v_resident::text,
    'claims', jsonb_build_object('sub', v_resident::text, 'role', 'authenticated', 'aal', 'aal1'))) -> 'claims';
  perform set_config('request.jwt.claims', v_claims::text, true);
  perform set_config('request.jwt.claim.sub', v_resident::text, true);
  execute 'set local role authenticated';
  execute 'explain (format json) ' || v_sql into v_plan;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.note('tenant_tables', 'payment_allocations plan has a Seq Scan (0 = no)', (v_plan::text like '%Seq Scan%')::int,
    (select count(*) from public.payment_allocations) || ' rows in table');
end $$;

select 'RESULT|' || scenario || '|' || metric || '|' || value || '|' || detail from lt_results order by seq;

rollback;
