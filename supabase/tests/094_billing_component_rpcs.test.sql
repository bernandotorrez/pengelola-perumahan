begin;
set search_path = public, extensions;
select plan(33);

-- bendahara ...106, ketua_rw ...102, warga C-12 ...111; estate kir2.
insert into public.estates (id, name, slug, short_code)
values ('94000000-0000-4000-8000-000000000001', 'Estate 94', 'estate-94', 'E94');

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
begin
  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('test.unit_c12', (select id::text from public.units where estate_id = v_estate and label = 'C-12'), true);
  perform set_config('test.unit_a1', (select id::text from public.units where estate_id = v_estate and label = 'A-1'), true);
  perform set_config('test.other_comp', (select id::text from public.billing_components where estate_id = '94000000-0000-4000-8000-000000000001'), true);
  perform set_config('test.cur', date_trunc('month', (now() at time zone 'Asia/Jakarta')::date)::date::text, true);
  perform set_config('test.next', (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) + interval '1 month')::date::text, true);
  perform set_config('test.prev', (date_trunc('month', (now() at time zone 'Asia/Jakarta')::date) - interval '1 month')::date::text, true);
end $$;

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');

-- Components
select ok(
  public.upsert_billing_component(null, 'Iuran Security') is not null,
  'bendahara creates a component'
);
select set_config('test.c_sec', (select id::text from public.billing_components where name = 'Iuran Security'), true);
select set_config('test.c_kas', public.upsert_billing_component(null, 'Iuran Kas')::text, true);
select set_config('test.c_sam', public.upsert_billing_component(null, 'Iuran Sampah')::text, true);
select set_config('test.c_off', public.upsert_billing_component(null, 'Komponen Mati', false)::text, true);

select throws_ok(
  $$ select public.upsert_billing_component(null, 'IURAN KAS') $$,
  'P0001', 'common.invalid_input',
  'a duplicate name ignoring case is rejected'
);
select throws_ok(
  $$ select public.upsert_billing_component(null, 'X') $$,
  'P0001', 'common.invalid_input',
  'a name shorter than 2 characters is rejected'
);
select is(
  (select is_active from public.billing_components where id = current_setting('test.c_off')::uuid),
  false,
  'a component can be created inactive'
);
select public.upsert_billing_component(current_setting('test.c_off')::uuid, 'Komponen Lama', false);
select is(
  (select name from public.billing_components where id = current_setting('test.c_off')::uuid),
  'Komponen Lama',
  'a component can be renamed'
);
select throws_ok(
  format($$ select public.upsert_billing_component(%L, 'Curian') $$, current_setting('test.other_comp')),
  'P0001', 'common.not_found',
  'a component of another estate cannot be changed'
);

-- Rates
select is(
  public.set_billing_rates(
    current_setting('test.next')::date,
    jsonb_build_array(
      jsonb_build_object('component_id', current_setting('test.c_sec'), 'amount', 95000),
      jsonb_build_object('component_id', current_setting('test.c_kas'), 'amount', 20000)
    ),
    'Rincian awal'
  ),
  2,
  'set_billing_rates writes one rate per component'
);
select is(
  (select amount from public.billing_rates where component_id = current_setting('test.c_sec')::uuid and effective_from = current_setting('test.next')::date),
  95000::bigint,
  'the security rate is stored'
);
select public.set_billing_rates(
  current_setting('test.next')::date,
  jsonb_build_array(jsonb_build_object('component_id', current_setting('test.c_sec'), 'amount', 99000))
);
select is(
  (select array_agg(amount order by amount) from public.billing_rates where component_id = current_setting('test.c_sec')::uuid),
  array[99000::bigint],
  'saving the same month again updates the rate instead of adding a row'
);

select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 1000}]'::jsonb) $$,
    (current_setting('test.next')::date + 1), current_setting('test.c_sec')),
  'P0001', 'common.invalid_input', 'a rate must start on day 1'
);
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 1000}]'::jsonb) $$,
    current_setting('test.prev'), current_setting('test.c_sec')),
  'P0001', 'common.invalid_input', 'a rate cannot start in a past month'
);
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 0}]'::jsonb) $$,
    current_setting('test.next'), current_setting('test.c_sec')),
  'P0001', 'common.invalid_input', 'a rate must be greater than zero'
);
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 1000}]'::jsonb) $$,
    current_setting('test.next'), current_setting('test.c_off')),
  'P0001', 'common.invalid_input', 'an inactive component cannot receive a rate'
);
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 1000}]'::jsonb) $$,
    current_setting('test.next'), current_setting('test.other_comp')),
  'P0001', 'common.invalid_input', 'a component of another estate cannot receive a rate'
);
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[]'::jsonb) $$, current_setting('test.next')),
  'P0001', 'common.invalid_input', 'an empty item list is rejected'
);
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 1000},{"component_id": "%s", "amount": 2000}]'::jsonb) $$,
    current_setting('test.next'), current_setting('test.c_sec'), current_setting('test.c_sec')),
  'P0001', 'common.invalid_input', 'the same component twice is rejected'
);

select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 99999999999999999999}]'::jsonb) $$,
    current_setting('test.next'), current_setting('test.c_sec')),
  'P0001', 'common.invalid_input', 'an absurdly large rate is rejected as invalid input'
);

-- Exemptions
select is(
  array_length(public.add_unit_component_exemption(
    current_setting('test.unit_c12')::uuid, array[current_setting('test.c_sam')::uuid],
    current_setting('test.cur')::date, null, 'Rumah belum dihuni'), 1),
  1,
  'an exemption is created for one component'
);
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'Tumpang tindih') $$,
    current_setting('test.unit_c12'), current_setting('test.c_sam'), current_setting('test.next')),
  'P0001', 'common.invalid_input', 'an overlapping active exemption is rejected'
);
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'abc') $$,
    current_setting('test.unit_a1'), current_setting('test.c_sam'), current_setting('test.cur')),
  'P0001', 'common.invalid_input', 'a reason shorter than 5 characters is rejected'
);
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'Surut ke belakang') $$,
    current_setting('test.unit_a1'), current_setting('test.c_sam'), current_setting('test.prev')),
  'P0001', 'common.invalid_input', 'an exemption cannot start in a past month'
);
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, %L, 'Berakhir sebelum mulai') $$,
    current_setting('test.unit_a1'), current_setting('test.c_sam'), current_setting('test.next'), current_setting('test.cur')),
  'P0001', 'common.invalid_input', 'an exemption cannot end before it starts'
);
select is(
  array_length(public.add_unit_component_exemption(
    current_setting('test.unit_a1')::uuid,
    array[current_setting('test.c_sec')::uuid, current_setting('test.c_kas')::uuid],
    current_setting('test.cur')::date, current_setting('test.next')::date, 'Renovasi dua bulan'), 1),
  2,
  'two components are exempted in one call'
);
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'Rumah tidak ada') $$,
    gen_random_uuid(), current_setting('test.c_sam'), current_setting('test.cur')),
  'P0001', 'common.not_found', 'an unknown unit is rejected'
);
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'Komponen asing') $$,
    current_setting('test.unit_a1'), current_setting('test.other_comp'), current_setting('test.cur')),
  'P0001', 'common.not_found', 'a component of another estate is rejected'
);

select public.revoke_unit_component_exemption(
  (select id from public.unit_component_exemptions where unit_id = current_setting('test.unit_c12')::uuid and revoked_at is null)
);
select ok(
  (select revoked_at is not null and revoked_by is not null from public.unit_component_exemptions where unit_id = current_setting('test.unit_c12')::uuid),
  'revoking fills revoked_at and revoked_by'
);
select lives_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'Diajukan ulang') $$,
    current_setting('test.unit_c12'), current_setting('test.c_sam'), current_setting('test.cur')),
  'after a revoke the same exemption can be added again'
);
select throws_ok(
  format($$ select public.revoke_unit_component_exemption(%L) $$, gen_random_uuid()),
  'P0001', 'common.not_found', 'revoking an unknown exemption is rejected'
);

-- Toggling without a name keeps the stored name
select public.upsert_billing_component(current_setting('test.c_off')::uuid, null, true);
select is(
  (select name || '/' || is_active::text from public.billing_components where id = current_setting('test.c_off')::uuid),
  'Komponen Lama/true',
  'activating without a name keeps the name'
);

-- Component limit: ipl + 4 created above = 5; fill to 12, then the 13th is refused
do $$
begin
  for i in 1..7 loop
    perform public.upsert_billing_component(null, 'Komponen Uji ' || i);
  end loop;
end $$;
select throws_ok(
  $$ select public.upsert_billing_component(null, 'Komponen Ke Tiga Belas') $$,
  'P0001', 'common.invalid_input', 'a thirteenth component is rejected'
);
select tests.clear_auth();

-- Authorization
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal1');
select throws_ok(
  $$ select public.upsert_billing_component(null, 'Tanpa MFA') $$,
  '42501', 'auth.mfa_required', 'MFA is required for component changes'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select throws_ok(
  format($$ select public.set_billing_rates(%L, '[{"component_id": "%s", "amount": 1000}]'::jsonb) $$,
    current_setting('test.next'), current_setting('test.c_sec')),
  '42501', 'finance.insufficient_permission', 'ketua_rw cannot set rates'
);
select tests.clear_auth();
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal2');
select throws_ok(
  format($$ select public.add_unit_component_exemption(%L, array[%L]::uuid[], %L, null, 'Warga mencoba') $$,
    current_setting('test.unit_c12'), current_setting('test.c_sam'), current_setting('test.cur')),
  '42501', 'finance.insufficient_permission', 'a resident cannot add exemptions'
);
select tests.clear_auth();

select * from finish();
rollback;
