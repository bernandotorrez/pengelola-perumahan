begin;
set search_path = public, extensions;
select plan(20);

-- super_admin ...101, ketua_rw ...102, bendahara ...106; estate kir2 (60 billable houses), house C-12.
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
  values (v_id, '00000000-0000-0000-0000-000000000001', current_setting('test.unit')::uuid, 'ipl', p_period, 'IPL ' || p_period, p_amount, p_period + 9, 'unpaid');
  return v_id;
end;
$$;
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
grant execute on function pg_temp.mkbill(date, bigint), pg_temp.q(text) to public;

-- A matrix: voiding a receipt of Rp 100.000 or more, and publishing levies of Rp 5.000.000 or more, need the Ketua RW
select tests.authenticate_as(current_setting('test.super')::uuid, 'aal2');
select public.set_approval_rules('receipt_void', '[{"amount_from":0,"amount_to":99999,"levels":[]},{"amount_from":100000,"amount_to":null,"levels":["ketua_rw"]}]'::jsonb);
select public.set_approval_rules('levy_publish', '[{"amount_from":0,"amount_to":4999999,"levels":[]},{"amount_from":5000000,"amount_to":null,"levels":["ketua_rw"]}]'::jsonb);

-- ---- levy publishing
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.create_levy('Iuran kecil', null, 50000, '2041-08-17', null, null) as small \gset
select is(public.publish_levy(:'small'), 60, 'a levy under the limit (60 x 50.000 = 3.000.000) is published at once');
select public.create_levy('Iuran besar', null, 100000, '2041-08-17', null, null) as big \gset
select is(public.publish_levy(:'big'), -1, 'a levy of 6.000.000 is sent for approval instead (-1)');
select is(pg_temp.q(format($$select status::text from public.levies where id = %L$$, :'big')), 'draft', 'it stays a draft');
select is(pg_temp.q(format($$select count(*)::text from public.bills where levy_id = %L$$, :'big')), '0', 'and no bill exists yet');
select is(pg_temp.q(format($$select count(*)::text from public.approval_requests where ref_id = %L and status = 'pending' and amount = 6000000$$, :'big')), '1', 'one pending request with the total as its amount');
select throws_ok(format($$select public.update_levy(%L, 'X', null, 1000, '2041-08-18', null, null)$$, :'big'), 'P0001', 'approval.request_pending', 'a levy waiting for approval cannot be changed');
select throws_ok(format($$select public.publish_levy(%L)$$, :'big'), 'P0001', 'approval.request_pending', 'nor sent twice');
select pg_temp.q(format($$select id::text from public.approval_requests where ref_id = %L$$, :'big')) as big_req \gset
select throws_ok(format($$select public.decide_approval_request(%L, 'approve')$$, :'big_req'), '42501', 'finance.insufficient_permission', 'the treasurer cannot decide on a request that needs the Ketua RW');

select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select is(jsonb_array_length(public.list_pending_approvals()), 1, 'the Ketua RW sees the pending request');
select is((public.list_pending_approvals() -> 0 ->> 'can_decide')::boolean, true, 'and may decide it');
select lives_ok(format($$select public.decide_approval_request(%L, 'approve')$$, :'big_req'), 'the Ketua RW approves');
select is(pg_temp.q(format($$select status::text || '/' || (select count(*) from public.bills where levy_id = %L) from public.levies where id = %L$$, :'big', :'big')), 'published/60', 'the levy is published with 60 bills');

-- ---- rejecting and cancelling
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.create_levy('Iuran ditolak', null, 100000, '2041-09-17', null, null) as rej \gset
select public.publish_levy(:'rej');
select pg_temp.q(format($$select id::text from public.approval_requests where ref_id = %L$$, :'rej')) as rej_req \gset
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(format($$select public.decide_approval_request(%L, 'reject')$$, :'rej_req'), 'P0001', 'common.invalid_input', 'a rejection needs a reason');
select public.decide_approval_request(:'rej_req', 'reject', 'Terlalu besar');
select is(pg_temp.q(format($$select status::text from public.approval_requests where id = %L$$, :'rej_req')), 'rejected', 'a rejected request ends');
select is(pg_temp.q(format($$select status::text from public.levies where id = %L$$, :'rej')), 'draft', 'and the levy stays a draft');
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select public.publish_levy(:'rej');
select pg_temp.q(format($$select id::text from public.approval_requests where ref_id = %L and status = 'pending'$$, :'rej')) as again \gset
select lives_ok(format($$select public.cancel_approval_request(%L)$$, :'again'), 'the requester can cancel a pending request');

-- ---- voiding a receipt
select pg_temp.mkbill('2041-02-01', 150000) as paid_bill \gset
select pg_temp.mkbill('2041-03-01', 50000) as small_bill \gset
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select (public.record_cash_payment(current_setting('test.unit')::uuid, array[:'paid_bill'::uuid], 150000, '00000000-0000-0000-0000-000000000702'::uuid, 'Tunai')).id as rec_big \gset
select (public.record_cash_payment(current_setting('test.unit')::uuid, array[:'small_bill'::uuid], 50000, '00000000-0000-0000-0000-000000000702'::uuid, 'Tunai')).id as rec_small \gset

select lives_ok(format($$select public.void_receipt(%L, 'Salah catat kecil')$$, :'rec_small'), 'a receipt under the limit is voided at once');
select is(pg_temp.q(format($$select (voided_at is not null)::text from public.receipts where id = %L$$, :'rec_small')), 'true', 'and it is void');

select public.void_receipt(:'rec_big', 'Salah catat besar');
select is(pg_temp.q(format($$select (voided_at is null)::text from public.receipts where id = %L$$, :'rec_big')), 'true', 'a receipt of 150.000 is not void yet: it waits');
select pg_temp.q(format($$select id::text from public.approval_requests where ref_id = %L$$, :'rec_big')) as void_req \gset
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.decide_approval_request(:'void_req', 'approve');
select is(pg_temp.q(format($$select (voided_at is not null)::text from public.receipts where id = %L$$, :'rec_big')), 'true', 'after the Ketua RW approves the receipt is void');

select tests.clear_auth();
select * from finish();
rollback;
