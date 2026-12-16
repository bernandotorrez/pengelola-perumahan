begin;
set search_path = public, extensions;
select plan(8);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_period date := date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date;
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.unit_c12', v_unit_c12::text, true);
  perform set_config('test.period', v_period::text, true);

  -- Preload Rp 150.000 deposit credit on C-12 before bill generation
  insert into public.unit_credits (estate_id, unit_id, amount, note)
  values (v_estate, v_unit_c12, 150000, 'Titipan saldo awal');
end $$;

-- 1. Bendahara with AAL2 updates IPL tariff for current/future month
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select is(
  public.set_billing_rates(
    (current_setting('test.period')::date + interval '1 month')::date,
    jsonb_build_array(jsonb_build_object(
      'component_id', (select id from public.billing_components where estate_id = '00000000-0000-0000-0000-000000000001' and code = 'ipl'),
      'amount', 175000)),
    'Tarif baru'),
  1,
  'bendahara sets upcoming monthly IPL billing rate'
);

-- 2 & 3. generate_monthly_bills creates 60 bills idempotently (2nd run inserts 0)
select is(
  public.generate_monthly_bills('00000000-0000-0000-0000-000000000001', current_setting('test.period')::date),
  60,
  'generate_monthly_bills generates bills for all 60 billable units'
);
select is(
  public.generate_monthly_bills('00000000-0000-0000-0000-000000000001', current_setting('test.period')::date),
  0,
  'generate_monthly_bills is idempotent on repeat run'
);

-- 4, 5, 6. C-12 bill auto-paid via deposit credit with receipt & paired net-0 reclassification cash transactions
select is(
  (select status::text from public.bills where unit_id = current_setting('test.unit_c12')::uuid and period = current_setting('test.period')::date),
  'paid',
  'apply_unit_credits automatically pays C-12 bill from deposit'
);
select is(
  (select coalesce(sum(amount), 0)::bigint from public.unit_credits where unit_id = current_setting('test.unit_c12')::uuid),
  0::bigint,
  'unit_credits balance is decremented to 0 after applying deposit'
);
select is(
  (select coalesce(sum(case when direction = 'in' then amount else -amount end), 0)::bigint
   from public.cash_transactions where is_reclassification = true),
  0::bigint,
  'reclassification cash transactions have net 0 cash impact'
);
select ok(
  exists (
    select 1 from public.receipts r
    join public.payments p on p.id = r.payment_id
    where r.unit_id = current_setting('test.unit_c12')::uuid and p.method = 'credit'
  ),
  'credit payment generates an official receipt'
);

-- 8. Resident creates 2 advance monthly bills on own unit C-12
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select count(*)::int from public.create_advance_bills(current_setting('test.unit_c12')::uuid, 2)),
  2,
  'resident creates 2 advance IPL bills on own unit'
);

select tests.clear_auth();
select * from finish();
rollback;
