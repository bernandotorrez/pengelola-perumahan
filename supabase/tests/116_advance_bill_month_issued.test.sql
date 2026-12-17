begin;
set search_path = public, extensions;
select plan(6);

-- warga C-12 ...111; another house, A-1, takes the part of "the rest of the estate"; estate kir2.
do $$
begin
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.unit', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'C-12'), true);
  perform set_config('test.other', (select id::text from public.units where estate_id = '00000000-0000-0000-0000-000000000001' and label = 'A-1'), true);
end $$;

select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
create temp table adv as select * from public.create_advance_bills(current_setting('test.unit')::uuid, 2);
select is((select count(*)::int from adv where is_advance), 2, 'two advance bills are added');

-- Nobody has issued those months yet: the resident may still take one back
select lives_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period desc limit 1)),
  'a month nobody has issued can still be cancelled');

-- The treasurer issues the first month for another house only (this resident's bill keeps its flag, as it did before
-- issuing learned to adopt such bills)
select tests.clear_auth();
insert into public.bills (estate_id, unit_id, bill_type, period, description, amount, due_date, status)
select '00000000-0000-0000-0000-000000000001', current_setting('test.other')::uuid, 'ipl', period,
  'IPL ' || to_char(period, 'MM/YYYY'), 150000, period + 9, 'unpaid'
from adv order by period limit 1;
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select is_advance::text from public.bills where id = (select id from adv order by period limit 1)),
  'true', 'the resident''s bill of that month still carries the advance flag');
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period limit 1)),
  'P0001', 'billing.month_issued', 'but it cannot be cancelled once the month has been issued');

-- The same repair the migration applies to bills already in that state
select tests.clear_auth();
update public.bills b
set is_advance = false, description = regexp_replace(b.description, ' \(Bayar di Muka\)$', '')
where b.id = (select id from adv order by period limit 1)
  and exists (select 1 from public.bills o where o.estate_id = b.estate_id and o.bill_type = 'ipl' and o.period = b.period
              and not o.is_advance and o.status <> 'cancelled' and o.id <> b.id);
select is(
  (select is_advance::text || '/' || description from public.bills where id = (select id from adv order by period limit 1)),
  'false/IPL ' || to_char((select min(period) from adv), 'MM/YYYY'), 'the repair turns it into an ordinary bill without the label');
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select throws_ok(
  format($$select public.cancel_advance_bill(%L)$$, (select id from adv order by period limit 1)),
  'P0001', 'common.invalid_input', 'and it is no longer an advance bill at all');

select tests.clear_auth();
select * from finish();
rollback;
