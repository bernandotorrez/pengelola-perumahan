begin;
set search_path = public, extensions;
select plan(11);

-- super_admin ...101, ketua_rw ...102, bendahara ...106; estate kir2, house C-12.
do $$
begin
  perform set_config('test.super', '11111111-1111-1111-1111-111111111101', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.unit', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
end $$;

create function pg_temp.mkbill(p_period date, p_amount bigint)
returns uuid
language plpgsql
security definer
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into public.bills (id, estate_id, unit_id, bill_type, period, description, amount, due_date, status)
  values (v_id, '00000000-0000-0000-0000-000000000001', current_setting('test.unit')::uuid, 'ipl', p_period,
          'IPL ' || p_period, p_amount, p_period + 9, 'unpaid');
  return v_id;
end;
$$;
create function pg_temp.bill_state(p_id uuid)
returns text
language sql
security definer
as $$ select status::text || '/' || waiver_level from public.bills where id = p_id $$;
create function pg_temp.steps(p_id uuid)
returns text
language sql
security definer
as $$
  select coalesce(string_agg(level || ':' || approver_role || ':' || decision, ',' order by level, decided_at), '')
  from public.approval_steps where ref_table = 'bills' and ref_id = p_id
$$;
create function pg_temp.notices(p_user uuid, p_like text)
returns integer
language sql
security definer
as $$ select count(*)::int from public.notifications where user_id = p_user and category = 'approval' and title like p_like $$;
grant execute on function pg_temp.mkbill(date, bigint), pg_temp.bill_state(uuid), pg_temp.steps(uuid), pg_temp.notices(uuid, text) to public;

select pg_temp.mkbill('2041-01-01', 50000) as small \gset
select pg_temp.mkbill('2041-02-01', 150000) as big \gset
select pg_temp.mkbill('2041-03-01', 150000) as to_reject \gset
select pg_temp.mkbill('2041-04-01', 150000) as own \gset

-- A matrix: waivers under Rp 100.000 need nobody, from Rp 100.000 the Ketua RW and then the Super Admin
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_approval_rules('bill_waiver', '[
  {"amount_from":0,"amount_to":99999,"levels":[]},
  {"amount_from":100000,"amount_to":null,"levels":["ketua_rw","super_admin"]}]'::jsonb);

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.waive_bill(:'small', 'Kasus kecil');
select is(pg_temp.bill_state(:'small'), 'waived/0', 'a small waiver takes effect at once when the matrix asks for nobody');

select public.waive_bill(:'big', 'Rumah kebakaran');
select is(pg_temp.bill_state(:'big'), 'waiver_pending/0', 'a large waiver waits');
select is(pg_temp.notices(current_setting('test.rw')::uuid, 'Pengajuan pembebasan tagihan menunggu persetujuan'), 1, 'the Ketua RW is told');

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_waiver(:'big', 'setuju');
select is(pg_temp.bill_state(:'big') || ' ' || pg_temp.steps(:'big'), 'waiver_pending/1 1:ketua_rw:approved', 'level 1 approves and the waiver still waits for level 2');
select is(pg_temp.notices(current_setting('test.super')::uuid, 'Pembebasan tagihan menunggu persetujuan tingkat 2'), 1, 'level 2 is told');
select throws_ok(format($$select public.approve_waiver(%L, null)$$, :'big'), '42501', 'finance.insufficient_permission', 'the Ketua RW cannot also take level 2');

select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select lives_ok(format($$select public.approve_waiver(%L, null)$$, :'big'), 'the Super Admin takes level 2');
select is(pg_temp.bill_state(:'big') || ' ' || pg_temp.steps(:'big'), 'waived/2 1:ketua_rw:approved,2:super_admin:approved', 'the bill is waived with both steps logged');

-- Rejecting sends the bill back to unpaid and is logged
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.waive_bill(:'to_reject', 'Alasan');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.reject_waiver(:'to_reject', 'kurang jelas');
select is(pg_temp.bill_state(:'to_reject') || ' ' || pg_temp.steps(:'to_reject'), 'unpaid/0 1:ketua_rw:rejected', 'a rejected waiver is unpaid again and the rejection is logged');

-- The requester cannot take a level of their own request
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.waive_bill(:'own', 'Diajukan admin');
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_waiver(:'own', null);
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select throws_ok(format($$select public.approve_waiver(%L, null)$$, :'own'), 'P0001', 'billing.self_review_forbidden', 'the Super Admin cannot approve level 2 of their own waiver');

-- Residents and security staff cannot decide at all
select tests.authenticate_as('11111111-1111-1111-1111-111111111111', 'aal1');
select throws_ok(format($$select public.approve_waiver(%L, null)$$, :'own'), '42501', null, 'a resident cannot approve a waiver');

select tests.clear_auth();
select * from finish();
rollback;
