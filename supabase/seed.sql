-- Local development seed ONLY (never used in staging/production).
-- Credentials: *@kir2.test / Password123!, platform@satupagar.test / Password123! (platform admin, estate-less)

do $$
declare
  v_estate_id uuid := '00000000-0000-0000-0000-000000000001';
  v_rt1 uuid := '00000000-0000-0000-0000-000000000101';
  v_rt2 uuid := '00000000-0000-0000-0000-000000000102';
  v_rt3 uuid := '00000000-0000-0000-0000-000000000103';
  v_blk_a uuid := '00000000-0000-0000-0000-000000000201';
  v_blk_b uuid := '00000000-0000-0000-0000-000000000202';
  v_blk_c uuid := '00000000-0000-0000-0000-000000000203';
  v_blk_d uuid := '00000000-0000-0000-0000-000000000204';
  v_blk_e uuid := '00000000-0000-0000-0000-000000000205';
  v_blk_f uuid := '00000000-0000-0000-0000-000000000206';
  v_unit_c12 uuid;
  v_unit_a3 uuid;
  v_hh_c12 uuid := '00000000-0000-0000-0000-000000000401';
  v_hh_a3 uuid := '00000000-0000-0000-0000-000000000402';
  v_head_c12 uuid := '00000000-0000-0000-0000-000000000501';
  v_head_a3 uuid := '00000000-0000-0000-0000-000000000510';

  v_pw text := extensions.crypt('Password123!', extensions.gen_salt('bf'));
  i int;
  v_num text;

  v_u_super uuid := '11111111-1111-1111-1111-111111111101';
  v_u_rw uuid := '11111111-1111-1111-1111-111111111102';
  v_u_rt1 uuid := '11111111-1111-1111-1111-111111111103';
  v_u_rt2 uuid := '11111111-1111-1111-1111-111111111104';
  v_u_rt3 uuid := '11111111-1111-1111-1111-111111111105';
  v_u_bend uuid := '11111111-1111-1111-1111-111111111106';
  v_u_sek uuid := '11111111-1111-1111-1111-111111111107';
  v_u_koord uuid := '11111111-1111-1111-1111-111111111108';
  v_u_sec1 uuid := '11111111-1111-1111-1111-111111111109';
  v_u_sec2 uuid := '11111111-1111-1111-1111-111111111110';
  v_u_c12 uuid := '11111111-1111-1111-1111-111111111111';
  v_u_pend uuid := '11111111-1111-1111-1111-111111111112';

  v_accounts jsonb := jsonb_build_array(
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111101', 'email', 'super_admin@kir2.test', 'name', 'Admin KIR 2'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111102', 'email', 'ketua_rw@kir2.test', 'name', 'Pak Ketua RW'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111103', 'email', 'ketua_rt1@kir2.test', 'name', 'Pak Ketua RT 01'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111104', 'email', 'ketua_rt2@kir2.test', 'name', 'Pak Ketua RT 02'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111105', 'email', 'ketua_rt3@kir2.test', 'name', 'Pak Rudi RT 03'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111106', 'email', 'bendahara@kir2.test', 'name', 'Pak Hendra Bendahara'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111107', 'email', 'sekretaris@kir2.test', 'name', 'Bu Ani Sekretaris'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111108', 'email', 'koordinator@kir2.test', 'name', 'Pak Koordinator Security'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111109', 'email', 'security1@kir2.test', 'name', 'Pak Joko Security'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111110', 'email', 'security2@kir2.test', 'name', 'Pak Slamet Security'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111111', 'email', 'warga.c12@kir2.test', 'name', 'Bu Sari'),
    jsonb_build_object('id', '11111111-1111-1111-1111-111111111112', 'email', 'warga.pending@kir2.test', 'name', 'Calon Warga A3')
  );
  v_acc jsonb;
  v_uid uuid;
begin
  -- Local Vault keys for identity encryption (local dev only)
  if not exists (select 1 from vault.secrets where name = 'identity_encryption_key') then
    perform vault.create_secret('local-dev-identity-encryption-key-32b', 'identity_encryption_key');
  end if;
  if not exists (select 1 from vault.secrets where name = 'identity_hmac_key') then
    perform vault.create_secret('local-dev-identity-hmac-key-32bytes', 'identity_hmac_key');
  end if;

  insert into public.app_config (key, value) values
    ('identity_key_version', '""'::jsonb),
    ('identity_maintenance', 'false'::jsonb)
  on conflict (key) do nothing;

  insert into public.estates (id, name, slug, short_code, address, city, timezone)
  values (v_estate_id, 'Perumahan KIR 2', 'kir2', 'KIR2', 'Jl. Raya KIR 2', 'Bekasi', 'Asia/Jakarta')
  on conflict (id) do nothing;

  insert into public.estate_settings (estate_id, security_post_phone)
  values (v_estate_id, '6281200000001')
  on conflict (estate_id) do nothing;

  insert into public.rts (id, estate_id, number, name) values
    (v_rt1, v_estate_id, 1, 'RT 01'),
    (v_rt2, v_estate_id, 2, 'RT 02'),
    (v_rt3, v_estate_id, 3, 'RT 03')
  on conflict (id) do nothing;

  insert into public.blocks (id, estate_id, rt_id, code, name, sort_order) values
    (v_blk_a, v_estate_id, v_rt1, 'A', 'Blok A', 1),
    (v_blk_b, v_estate_id, v_rt1, 'B', 'Blok B', 2),
    (v_blk_d, v_estate_id, v_rt2, 'D', 'Blok D', 3),
    (v_blk_e, v_estate_id, v_rt2, 'E', 'Blok E', 4),
    (v_blk_c, v_estate_id, v_rt3, 'C', 'Blok C', 5),
    (v_blk_f, v_estate_id, v_rt3, 'F', 'Blok F', 6)
  on conflict (id) do nothing;

  -- 60 units across 6 blocks (10 per block; Block C uses C-1..C-9 + C-12)
  for i in 1..10 loop
    insert into public.units (estate_id, block_id, rt_id, number, label) values
      (v_estate_id, v_blk_a, v_rt1, i::text, 'A-' || i::text),
      (v_estate_id, v_blk_b, v_rt1, i::text, 'B-' || i::text),
      (v_estate_id, v_blk_d, v_rt2, i::text, 'D-' || i::text),
      (v_estate_id, v_blk_e, v_rt2, i::text, 'E-' || i::text),
      (v_estate_id, v_blk_f, v_rt3, i::text, 'F-' || i::text)
    on conflict (estate_id, label) do nothing;

    v_num := case when i = 10 then '12' else i::text end;
    insert into public.units (estate_id, block_id, rt_id, number, label) values
      (v_estate_id, v_blk_c, v_rt3, v_num, 'C-' || v_num)
    on conflict (estate_id, label) do nothing;
  end loop;

  select id into v_unit_c12 from public.units where estate_id = v_estate_id and label = 'C-12';
  select id into v_unit_a3 from public.units where estate_id = v_estate_id and label = 'A-3';

  -- Create local auth accounts with empty-string token columns for GoTrue compatibility
  for v_acc in select * from jsonb_array_elements(v_accounts) loop
    v_uid := (v_acc ->> 'id')::uuid;
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token,
      created_at, updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_uid,
      'authenticated',
      'authenticated',
      v_acc ->> 'email',
      v_pw,
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_acc ->> 'name'),
      '', '', '', '', '', '', '', '',
      now(),
      now()
    ) on conflict (id) do nothing;

    insert into auth.identities (
      id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) values (
      gen_random_uuid(),
      v_uid,
      jsonb_build_object('sub', v_uid::text, 'email', v_acc ->> 'email'),
      'email',
      v_uid::text,
      now(),
      now(),
      now()
    ) on conflict do nothing;

    update public.profiles
    set estate_id = v_estate_id,
        full_name = v_acc ->> 'name',
        privacy_consent_version = '2026-12-v1',
        privacy_consent_at = now()
    where id = v_uid;
  end loop;

  -- Roles
  insert into public.user_roles (estate_id, user_id, role, rt_id) values
    (v_estate_id, v_u_super, 'super_admin', null),
    (v_estate_id, v_u_rw, 'ketua_rw', null),
    (v_estate_id, v_u_rt1, 'ketua_rt', v_rt1),
    (v_estate_id, v_u_rt2, 'ketua_rt', v_rt2),
    (v_estate_id, v_u_rt3, 'ketua_rt', v_rt3),
    (v_estate_id, v_u_bend, 'bendahara', null),
    (v_estate_id, v_u_sek, 'sekretaris', null),
    (v_estate_id, v_u_koord, 'koordinator_security', null),
    (v_estate_id, v_u_sec1, 'security', null),
    (v_estate_id, v_u_sec2, 'security', null)
  on conflict do nothing;

  -- Verified household at C-12 (Bu Sari + 3 family members)
  insert into public.households (
    id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by, verified_by, verified_at
  ) values (
    v_hh_c12, v_estate_id, v_unit_c12, v_rt3, 'verified', 'owner', '2025-01-01', v_u_c12, v_u_rt3, now()
  ) on conflict (id) do nothing;

  insert into public.residents (
    id, estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, gender, birth_date, residency_status, is_active, joined_at
  ) values
    (v_head_c12, v_estate_id, v_hh_c12, v_unit_c12, v_rt3, v_u_c12, 'Bu Sari', 'head', 'female', '1968-05-14', 'permanent', true, '2025-01-01'),
    ('00000000-0000-0000-0000-000000000502', v_estate_id, v_hh_c12, v_unit_c12, v_rt3, null, 'Pak Budi', 'husband', 'male', '1966-03-20', 'permanent', true, '2025-01-01'),
    ('00000000-0000-0000-0000-000000000503', v_estate_id, v_hh_c12, v_unit_c12, v_rt3, null, 'Andi Pratama', 'child', 'male', '1998-08-12', 'permanent', true, '2025-01-01'),
    ('00000000-0000-0000-0000-000000000504', v_estate_id, v_hh_c12, v_unit_c12, v_rt3, null, 'Siti Lestari', 'child', 'female', '2010-11-03', 'permanent', true, '2025-01-01')
  on conflict (id) do nothing;

  update public.households set head_resident_id = v_head_c12 where id = v_hh_c12;

  -- Pending household at A-3
  insert into public.households (
    id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by
  ) values (
    v_hh_a3, v_estate_id, v_unit_a3, v_rt1, 'pending_verification', 'tenant', current_date, v_u_pend
  ) on conflict (id) do nothing;

  insert into public.residents (
    id, estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, gender, birth_date, residency_status, is_active
  ) values (
    v_head_a3, v_estate_id, v_hh_a3, v_unit_a3, v_rt1, v_u_pend, 'Calon Warga A3', 'head', 'male', '1992-04-10', 'contract', true
  ) on conflict (id) do nothing;

  update public.households set head_resident_id = v_head_a3 where id = v_hh_a3;

  -- Finance seed: Cash accounts, 17 system cash categories, default payment account, initial IPL rate
  insert into public.cash_accounts (
    id, estate_id, name, type, bank_name, account_number, account_holder, is_payment_destination, opening_balance, opening_date
  ) values
    ('00000000-0000-0000-0000-000000000701', v_estate_id, 'BCA Perumahan KIR 2', 'bank', 'BCA', '7410889900', 'Paguyuban Warga KIR 2', true, 25000000, '2026-01-01'),
    ('00000000-0000-0000-0000-000000000702', v_estate_id, 'Kas Tunai Bendahara', 'cash', null, null, null, false, 2500000, '2026-01-01')
  on conflict (id) do nothing;

  update public.estate_settings
  set default_payment_cash_account_id = '00000000-0000-0000-0000-000000000701'
  where estate_id = v_estate_id
    and default_payment_cash_account_id is null;

  insert into public.cash_categories (estate_id, direction, code, name, is_system, sort_order) values
    (v_estate_id, 'in', 'ipl', 'Iuran Pengelolaan Lingkungan (IPL)', true, 1),
    (v_estate_id, 'in', 'levy', 'Iuran Insidental', true, 2),
    (v_estate_id, 'in', 'asset_rental', 'Sewa Aset & Fasilitas', true, 3),
    (v_estate_id, 'in', 'unit_deposit_in', 'Titipan / Kelebihan Bayar Warga', true, 4),
    (v_estate_id, 'in', 'transfer_in', 'Transfer Masuk Antar Kas', true, 5),
    (v_estate_id, 'in', 'donation', 'Sumbangan', true, 6),
    (v_estate_id, 'in', 'other_in', 'Pemasukan Lainnya', true, 7),
    (v_estate_id, 'in', 'umkm_ad', 'Iklan UMKM', true, 8),
    (v_estate_id, 'out', 'unit_deposit_out', 'Pemakaian Deposit Warga (Reklasifikasi)', true, 1),
    (v_estate_id, 'out', 'transfer_out', 'Transfer Keluar Antar Kas', true, 2),
    (v_estate_id, 'out', 'security_salary', 'Gaji Security', true, 3),
    (v_estate_id, 'out', 'cleaning', 'Kebersihan & Sampah', true, 4),
    (v_estate_id, 'out', 'utilities', 'Listrik & Air Fasum', true, 5),
    (v_estate_id, 'out', 'maintenance', 'Perbaikan & Perawatan', true, 6),
    (v_estate_id, 'out', 'events', 'Kegiatan Warga', true, 7),
    (v_estate_id, 'out', 'admin', 'Administrasi & Kesekretariatan', true, 8),
    (v_estate_id, 'out', 'social', 'Sosial (Duka / Sakit)', true, 9),
    (v_estate_id, 'out', 'other_out', 'Pengeluaran Lainnya', true, 10)
  on conflict (estate_id, direction, name) do nothing;

  insert into public.billing_rates (estate_id, bill_type, amount, effective_from, note, created_by)
  values (v_estate_id, 'ipl', 150000, '2026-01-01', 'Tarif IPL Dasar KIR 2', v_u_bend)
  on conflict do nothing;

  insert into public.document_folders (estate_id, name, system_code, default_access, sort_order) values
    (v_estate_id, 'Laporan Keuangan', 'finance_reports', 'residents', 1),
    (v_estate_id, 'Notulen Rapat', 'minutes', 'board', 2),
    (v_estate_id, 'AD/ART & Peraturan', 'bylaws', 'residents', 3),
    (v_estate_id, 'SK Pengurus', 'decrees', 'board', 4),
    (v_estate_id, 'Surat Masuk/Keluar', 'letters', 'board', 5),
    (v_estate_id, 'Formulir', 'forms', 'residents', 6),
    (v_estate_id, 'Kontrak Vendor', 'contracts', 'board', 7),
    (v_estate_id, 'Lainnya', 'other', 'board', 8)
  on conflict (estate_id, system_code) where system_code is not null do nothing;
end $$;

-- Multi-estate dev fixtures (T5.04). DEV ONLY, like everything in this file.
--   * 'demo' estate: slug demo (http://demo.localhost:5173), no units and no residents, only the defaults every new
--     estate gets (settings, cash categories, document folders). It exists so cross-estate behaviour (subdomain
--     routing, "estate inactive", platform console) can be exercised without touching the 60-unit KIR 2 data.
--   * platform@satupagar.test: platform administrator. Estate-less on purpose (no profile estate, no roles); it
--     can use the platform console only. Its MFA factor must be enrolled before platform actions (aal2).
do $$
declare
  v_demo uuid := '00000000-0000-0000-0000-000000000002';
  v_platform uuid := '22222222-2222-2222-2222-222222222201';
begin
  insert into public.estates (id, name, slug, short_code, address, city, timezone)
  values (v_demo, 'Perumahan Demo', 'demo', 'DEMO', 'Jl. Contoh No. 1', 'Jakarta', 'Asia/Jakarta')
  on conflict (id) do nothing;
  perform private.seed_estate_defaults(v_demo);

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token,
    created_at, updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000', v_platform, 'authenticated', 'authenticated',
    'platform@satupagar.test', extensions.crypt('Password123!', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', 'Admin Platform'),
    '', '', '', '', '', '', '', '',
    now(), now()
  ) on conflict (id) do nothing;

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_platform,
    jsonb_build_object('sub', v_platform::text, 'email', 'platform@satupagar.test'),
    'email', v_platform::text, now(), now(), now()
  ) on conflict do nothing;

  update public.profiles
  set privacy_consent_version = '2026-12-v1', privacy_consent_at = now()
  where id = v_platform;

  insert into public.platform_admins (user_id) values (v_platform) on conflict do nothing;
end $$;
