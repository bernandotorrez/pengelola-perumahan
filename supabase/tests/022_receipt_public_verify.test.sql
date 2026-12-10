begin;
set search_path = public, extensions;
select plan(5);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_unit_c12 uuid;
  v_warga uuid := '11111111-1111-1111-1111-111111111111';
  v_pay_valid uuid := gen_random_uuid();
  v_pay_void uuid := gen_random_uuid();
begin
  select id into v_unit_c12 from public.units where estate_id = v_estate and label = 'C-12';

  insert into public.payments (id, estate_id, unit_id, submitted_by, method, amount, status) values
    (v_pay_valid, v_estate, v_unit_c12, v_warga, 'cash', 150000, 'approved'),
    (v_pay_void, v_estate, v_unit_c12, v_warga, 'cash', 300000, 'approved');

  insert into public.receipts (estate_id, payment_id, unit_id, number, public_code, snapshot) values (
    v_estate, v_pay_valid, v_unit_c12, 'KIR2/IPL/2026/12/00881', 'VALIDCODE1',
    jsonb_build_object('total', 150000, 'payer_name', 'Rahasia Nama Warga')
  );

  insert into public.receipts (estate_id, payment_id, unit_id, number, public_code, voided_at, void_reason, snapshot) values (
    v_estate, v_pay_void, v_unit_c12, 'KIR2/IPL/2026/12/00882', 'VOIDCODE22', now(), 'Salah input nominal',
    jsonb_build_object('total', 300000, 'payer_name', 'Rahasia Nama Warga')
  );
end $$;

-- 1 & 2. Anon can verify valid receipt code and receives zero PII
set local role anon;
select is(
  (public.verify_receipt_public('VALIDCODE1', '127.0.0.1') ->> 'status'),
  'valid',
  'anon verifies valid receipt public_code'
);
select is(
  (public.verify_receipt_public('VALIDCODE1', '127.0.0.1') ? 'payer_name'),
  false,
  'public verification response never leaks payer_name PII'
);

-- 3. Voided receipt reports status = void
select is(
  (public.verify_receipt_public('VOIDCODE22', '127.0.0.1') ->> 'status'),
  'void',
  'voided receipt reports status = void'
);

-- 4. Unknown code returns status = not_found
select is(
  (public.verify_receipt_public('DOESNOTEXI', '127.0.0.1') ->> 'status'),
  'not_found',
  'unknown code returns not_found'
);

-- 5. Anon still cannot SELECT receipts table directly
select throws_ok(
  $$ select number from public.receipts $$,
  '42501',
  null,
  'anon has zero direct SELECT access on receipts table'
);

reset role;
select * from finish();
rollback;
