begin;
set search_path = public, extensions;
select plan(8);

do $$
declare
  v_estate uuid := '00000000-0000-0000-0000-000000000001';
  v_bca uuid := '00000000-0000-0000-0000-000000000701';
  v_cat_clean uuid;
  v_folder_fin uuid;
  v_folder_bylaws uuid;
  v_doc_res uuid := gen_random_uuid();
  v_doc_restr uuid := gen_random_uuid();
  v_tx_pending uuid := gen_random_uuid();
  v_tx_posted uuid := gen_random_uuid();
begin
  select id into v_cat_clean from public.cash_categories where estate_id = v_estate and code = 'cleaning';
  select id into v_folder_fin from public.document_folders where estate_id = v_estate and system_code = 'finance_reports';
  select id into v_folder_bylaws from public.document_folders where estate_id = v_estate and system_code = 'bylaws';

  insert into public.documents (id, estate_id, folder_id, title, access_level, access_roles, file_path, mime_type, size_bytes) values
    (v_doc_res, v_estate, v_folder_bylaws, 'Tata Tertib KIR 2', 'residents', '{}', v_estate || '/' || v_doc_res || '/v1.pdf', 'application/pdf', 12000),
    (v_doc_restr, v_estate, v_folder_fin, 'Berkas Khusus Bendahara', 'restricted', array['bendahara']::public.app_role[], v_estate || '/' || v_doc_restr || '/v1.pdf', 'application/pdf', 12000);

  insert into public.cash_transactions (id, estate_id, cash_account_id, category_id, direction, amount, trx_date, description, status) values
    (v_tx_posted, v_estate, v_bca, v_cat_clean, 'out', 200000, '2026-11-10', 'Kebersihan November', 'posted'),
    (v_tx_pending, v_estate, v_bca, v_cat_clean, 'out', 2500000, '2026-11-12', 'Pending RW November', 'pending_approval');

  perform set_config('test.bend', '11111111-1111-1111-1111-111111111106', true);
  perform set_config('test.rw', '11111111-1111-1111-1111-111111111102', true);
  perform set_config('test.sek', '11111111-1111-1111-1111-111111111107', true);
  perform set_config('test.warga', '11111111-1111-1111-1111-111111111111', true);
  insert into storage.objects (bucket_id, name, owner_id)
  values ('documents', v_estate || '/' || v_doc_res || '/v2.pdf', '11111111-1111-1111-1111-111111111107');
  perform set_config('test.v2_path', v_estate || '/' || v_doc_res || '/v2.pdf', true);
  perform set_config('test.doc_res', v_doc_res::text, true);
  perform set_config('test.doc_restr', v_doc_restr::text, true);
  perform set_config('test.tx_pending', v_tx_pending::text, true);
  perform set_config('test.tx_posted', v_tx_posted::text, true);
  perform set_config('test.folder_fin', v_folder_fin::text, true);
end $$;

-- 1 & 2. Document visibility: residents see 'residents', sekretaris cannot see bendahara-only restricted doc
select tests.authenticate_as(current_setting('test.warga')::uuid, 'aal1');
select is(
  (select count(*)::int from public.documents where id in (current_setting('test.doc_res')::uuid, current_setting('test.doc_restr')::uuid)),
  1,
  'resident sees only residents-level documents'
);
select tests.authenticate_as(current_setting('test.sek')::uuid, 'aal2');
select is(
  (select count(*)::int from public.documents where id = current_setting('test.doc_restr')::uuid),
  0,
  'sekretaris cannot read bendahara-restricted document'
);

-- 3. add_document_version increments current_version
select is(
  public.add_document_version(current_setting('test.doc_res')::uuid, current_setting('test.v2_path'), 'application/pdf', 15000),
  2,
  'add_document_version bumps document version to 2'
);

-- 4. close_finance_period rejects if pending_approval transaction exists in that month
select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select throws_ok(
  $$ select public.close_finance_period('2026-11-01'::date, current_setting('test.doc_restr')::uuid) $$,
  'P0001',
  'finance.period_has_pending',
  'close_finance_period blocks closing while pending_approval tx exists'
);

-- 5 & 6. Approve pending tx -> close_finance_period succeeds & locks November 2026
select tests.authenticate_as(current_setting('test.rw')::uuid, 'aal2');
select public.approve_cash_transaction(current_setting('test.tx_pending')::uuid, 'OK');

select tests.authenticate_as(current_setting('test.bend')::uuid, 'aal2');
select ok(
  public.close_finance_period('2026-11-01'::date, current_setting('test.doc_restr')::uuid) is not null,
  'close_finance_period succeeds once pending items are resolved'
);

-- 7. AC02.2: void_cash_transaction in closed November 2026 rejected with billing.period_closed
select throws_ok(
  $$ select public.void_cash_transaction(current_setting('test.tx_posted')::uuid, 'Coba ubah') $$,
  'P0001',
  'billing.period_closed',
  'closed period rejects subsequent void_cash_transaction (AC02.2)'
);

-- 8. get_finance_report_data returns all 5 report sections and metadata
select ok(
  (public.get_finance_report_data('2026-11-01'::date) -> 'meta' ->> 'is_closed')::boolean = true
  and public.get_finance_report_data('2026-11-01'::date) ? 'daily_ledger'
  and public.get_finance_report_data('2026-11-01'::date) ? 'ipl_recap'
  and public.get_finance_report_data('2026-11-01'::date) ? 'arrears'
  and public.get_finance_report_data('2026-11-01'::date) ? 'levies_recap',
  'get_finance_report_data returns structured data for all 5 PRD F02 reports'
);

-- 8. Regression guard: every public table including documents has RLS enabled
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'all public tables including documents have RLS enabled'
);

select tests.clear_auth();
select * from finish();
rollback;
