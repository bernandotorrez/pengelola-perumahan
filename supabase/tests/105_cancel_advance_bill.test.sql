begin;
set search_path = public, extensions;
select plan(16);

-- warga C-12 ...111 (RT 03), ketua_rw ...102; estate kir2.
do $$
begin
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.unit', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
end $$;

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
create temp table adv as select * from public.create_advance_bills(current_setting('test.unit')::uuid, 3);
select is((select count(*)::int from adv), 3, 'three advance bills are created');
select is((select count(*)::int from adv where is_advance), 3, 'and they are marked as advance bills');
select is(
  (select count(*)::int from public.bills where unit_id = current_setting('test.unit')::uuid and bill_type = 'ipl' and is_advance and description not like '%(Bayar di Muka)'),
  0,
  'every advance bill still carries the "(Bayar di Muka)" label'
);

-- The resident can remove one that is still unpaid
select lives_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period limit 1)),
  'the resident cancels an unpaid advance bill'
);
select is(
  (select status::text || '/' || cancelled_reason from public.bills where id = (select id from adv order by period limit 1)),
  'cancelled/Dibatalkan oleh warga',
  'it is cancelled with a reason, never deleted'
);
select is(
  (select count(*)::int from public.bills where id = (select id from adv order by period limit 1)),
  1,
  'the row is kept'
);

-- Not twice, and not a bill that is already being paid
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period limit 1)),
  'P0001', 'billing.bill_not_payable', 'a cancelled bill cannot be cancelled again'
);
select tests.clear_auth();
update public.bills set status = 'pending_verification' where id = (select id from adv order by period offset 1 limit 1);
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period offset 1 limit 1)),
  'P0001', 'billing.bill_not_payable', 'a bill whose payment is being verified cannot be cancelled'
);

-- Not a bill the treasurer issued
select tests.clear_auth();
insert into public.bills (estate_id, unit_id, bill_type, period, description, amount, due_date, status)
values ('00000000-0000-0000-0000-000000000001', current_setting('test.unit')::uuid, 'ipl', '2040-01-01', 'IPL 01/2040', 150000, '2040-01-10', 'unpaid')
returning id as monthly \gset
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, :'monthly'),
  'P0001', 'common.invalid_input', 'a bill issued by the treasurer is not an advance bill and stays'
);

-- Not someone else's
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period offset 2 limit 1)),
  '42501', null, 'someone who does not live in the house cannot cancel it'
);
select throws_ok($$select public.cancel_advance_bill(gen_random_uuid())$$, 'P0001', 'common.not_found', 'an unknown bill is not found');
select throws_ok($$select public.cancel_advance_bill(null)$$, 'P0001', 'common.invalid_input', 'a missing id is invalid input');

-- After cancelling, the month can be added again
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select tests.clear_auth();
update public.bills set status = 'cancelled', cancelled_reason = 'uji' where id in (select id from adv);
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select count(*)::int from public.create_advance_bills(current_setting('test.unit')::uuid, 1)),
  1,
  'a month can be added again after its advance bill was cancelled'
);

-- Once the month is issued by the treasurer, the advance bill is the treasurer's bill
select tests.clear_auth();
select period as adv_period, id as adv_id from public.bills
  where unit_id = current_setting('test.unit')::uuid and is_advance and status = 'unpaid' order by period limit 1 \gset
select ok((select count(*) from public.generate_monthly_bills('00000000-0000-0000-0000-000000000001', :'adv_period'::date)) is not null, 'the month is issued');
select is(
  (select is_advance::text || '/' || description from public.bills where id = :'adv_id'),
  'false/IPL ' || to_char(:'adv_period'::date, 'MM/YYYY'),
  'the resident''s advance bill for that month becomes the issued bill, without the advance label'
);
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, :'adv_id'),
  'P0001', 'common.invalid_input', 'and the resident can no longer cancel it'
);

select tests.clear_auth();
select * from finish();
rollback;
