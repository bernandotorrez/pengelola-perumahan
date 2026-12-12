-- Light load test (T4.10). Run through scripts/load-test.mjs against a LOCAL database only.
--
-- Everything happens inside one transaction that always ends in ROLLBACK: a dedicated synthetic
-- estate (500 units, 2,500 residents with accounts, 60 months of bills, 100,000 visitor logs) is
-- built, measured and discarded. Nothing is committed, so the seeded estate stays untouched.
--
-- Output: lines prefixed "RESULT|scenario|metric|value|detail" that the wrapper turns into a table.

\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

begin;
set local lock_timeout = '10s';
set local statement_timeout = '20min';

create temp table lt_results (seq serial, scenario text, metric text, value numeric, detail text);

create function pg_temp.note(p_scenario text, p_metric text, p_value numeric, p_detail text default '')
returns void language sql as $$
  insert into lt_results (scenario, metric, value, detail) values (p_scenario, p_metric, round(p_value, 2), p_detail)
$$;

create function pg_temp.ms_since(p_start timestamptz) returns numeric language sql as $$
  select extract(epoch from (clock_timestamp() - p_start)) * 1000
$$;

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
create function pg_temp.bench_query(p_scenario text, p_label text, p_sql text, p_iterations int, p_user uuid, p_aal text default 'aal1')
returns void language plpgsql as $$
declare
  v_claims jsonb;
  v_times numeric[] := '{}';
  v_t timestamptz;
  i int;
  v_plan jsonb;
  v_rows bigint;
begin
  v_claims := private.custom_access_token_hook(jsonb_build_object('user_id', p_user::text,
    'claims', jsonb_build_object('sub', p_user::text, 'role', 'authenticated', 'aal', p_aal))) -> 'claims';
  perform set_config('request.jwt.claims', v_claims::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  execute 'set local role authenticated';
  for i in 0..p_iterations loop
    v_t := clock_timestamp();
    -- the length() filter forces every column (including a function result) to be computed
    execute 'select count(*) from (' || p_sql || ') q where length(q::text) >= 0' into v_rows;
    if i > 0 then v_times := v_times || pg_temp.ms_since(v_t); end if;
  end loop;
  execute 'explain (analyze, format json) ' || p_sql into v_plan;
  execute 'reset role';
  perform pg_temp.note(p_scenario, p_label || ' p50 (ms)', (select percentile_cont(0.5) within group (order by x) from unnest(v_times) x)::numeric,
    v_rows || ' rows, ' || p_iterations || ' runs');
  perform pg_temp.note(p_scenario, p_label || ' p95 (ms)', (select percentile_cont(0.95) within group (order by x) from unnest(v_times) x)::numeric);
  perform pg_temp.note(p_scenario, p_label || ' max (ms)', (select max(x) from unnest(v_times) x));
  perform pg_temp.note(p_scenario, p_label || ' EXPLAIN execution (ms)', (v_plan -> 0 ->> 'Execution Time')::numeric,
    'planning ' || round((v_plan -> 0 ->> 'Planning Time')::numeric, 2) || ' ms');
end $$;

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

select 'RESULT|' || scenario || '|' || metric || '|' || value || '|' || detail from lt_results order by seq;

rollback;
