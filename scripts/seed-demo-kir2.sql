-- Demo data for the estate served at https://demo-kir2.satupagar.web.id (staging project ONLY).
--
-- Run it once in the Supabase SQL Editor of the STAGING project, after the migrations have been pushed.
-- Never run it against production. All people, units and amounts are invented; no real resident data.
--
-- Password: leave v_password as it is and the script generates a random password and shows it in the result
-- grid at the end (the only place it is shown; copy it then). Or replace the text on the v_password line with
-- a password of your own (12+ characters, not starting with GANTI). Every demo account shares it. Running the
-- script again resets all demo accounts to the password of that run.
--
-- Idempotent: ids are derived from md5('demo-kir2:<key>'), so a second run only fills in what is missing.
-- Accounts (all <name>@demo-kir2.test): admin, ketua.rw, ketua.rt1, ketua.rt2, ketua.rt3, bendahara,
-- sekretaris, koordinator, security1, security2, warga (Bu Sari, unit C-12), calon.warga (pending, unit A-3).
-- Estate slug: demo-kir2  ->  host demo-kir2.<base domain>.

-- Deterministic id helper; lives in the session's temp schema, so nothing is added to the public API surface.
create or replace function pg_temp.demo_kir2_id(p_key text) returns uuid
language sql immutable as $$ select md5('demo-kir2:' || p_key)::uuid $$;

create temp table if not exists pg_temp.demo_kir2_credentials (password text);
truncate pg_temp.demo_kir2_credentials;

do $demo$
declare
  v_password text := 'GANTI_SANDI_DEMO';

  v_estate uuid := pg_temp.demo_kir2_id('estate');
  v_cash uuid := pg_temp.demo_kir2_id('cash-bank');
  v_till uuid := pg_temp.demo_kir2_id('cash-till');
  v_rt uuid[];
  v_blocks text[] := array['A', 'B', 'C', 'D', 'E', 'F'];
  v_block_rt int[] := array[1, 1, 3, 2, 2, 3];
  v_block uuid;
  v_rt_id uuid;
  v_unit uuid;
  v_label text;
  v_i int;
  v_b int;
  v_bend uuid;
  v_hash text;
  v_acc record;
  v_month date := date_trunc('month', now() at time zone 'Asia/Jakarta')::date;
  v_period date;
  v_m int;
  v_status public.bill_status;
  v_bill uuid;
  v_pay uuid;
  v_hh uuid;
  v_head uuid;
  v_n int;
  v_first text[] := array['Budi', 'Siti', 'Agus', 'Dewi', 'Hendra', 'Rina', 'Joko', 'Wati', 'Bambang', 'Ani',
                          'Dedi', 'Lilis', 'Eko', 'Yanti', 'Rudi', 'Maya', 'Tono', 'Sari', 'Irfan', 'Nur'];
  v_last text[] := array['Santoso', 'Wijaya', 'Hartono', 'Lestari', 'Pratama', 'Kusuma', 'Saputra', 'Rahayu', 'Nugroho',
                         'Susanti', 'Setiawan', 'Purnama', 'Hidayat', 'Wulandari', 'Firmansyah', 'Maharani', 'Gunawan',
                         'Permata', 'Siregar', 'Anggraini'];
begin
  if left(v_password, 5) = 'GANTI' then
    v_password := translate(encode(extensions.gen_random_bytes(15), 'base64'), '+/=', 'xyz');
  elsif length(v_password) < 12 then
    raise exception 'v_password is % characters; use at least 12.', length(v_password);
  end if;
  insert into pg_temp.demo_kir2_credentials values (v_password);

  -- Identity keys (Vault). Only created when missing; staging may already have them.
  if not exists (select 1 from vault.secrets where name = 'identity_encryption_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'identity_encryption_key');
  end if;
  if not exists (select 1 from vault.secrets where name = 'identity_hmac_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'identity_hmac_key');
  end if;
  insert into public.app_config (key, value) values
    ('identity_key_version', '""'::jsonb),
    ('identity_maintenance', 'false'::jsonb)
  on conflict (key) do nothing;

  -- Estate + defaults (settings, system cash categories, document folders)
  insert into public.estates (id, name, slug, short_code, address, city, timezone)
  values (v_estate, 'Perumahan KIR 2 (Demo)', 'demo-kir2', 'KIR2D', 'Jl. Raya KIR 2', 'Bekasi', 'Asia/Jakarta')
  on conflict (id) do nothing;
  perform private.seed_estate_defaults(v_estate);

  -- Structure: 3 RT, 6 blocks, 60 units (Block C uses C-1..C-9 and C-12)
  for v_i in 1..3 loop
    insert into public.rts (id, estate_id, number, name)
    values (pg_temp.demo_kir2_id('rt' || v_i), v_estate, v_i, 'RT 0' || v_i)
    on conflict (id) do nothing;
  end loop;
  for v_b in 1..6 loop
    v_rt_id := pg_temp.demo_kir2_id('rt' || v_block_rt[v_b]);
    insert into public.blocks (id, estate_id, rt_id, code, name, sort_order)
    values (pg_temp.demo_kir2_id('block-' || v_blocks[v_b]), v_estate, v_rt_id, v_blocks[v_b], 'Blok ' || v_blocks[v_b], v_b)
    on conflict (id) do nothing;
    for v_i in 1..10 loop
      v_label := v_blocks[v_b] || '-' || case when v_blocks[v_b] = 'C' and v_i = 10 then '12' else v_i::text end;
      insert into public.units (id, estate_id, block_id, rt_id, number, label)
      values (pg_temp.demo_kir2_id('unit-' || v_label), v_estate, pg_temp.demo_kir2_id('block-' || v_blocks[v_b]), v_rt_id,
              split_part(v_label, '-', 2), v_label)
      on conflict (id) do nothing;
    end loop;
  end loop;

  -- Auth accounts + roles
  v_hash := extensions.crypt(v_password, extensions.gen_salt('bf'));
  for v_acc in
    select * from (values
      ('admin', 'Admin KIR 2 Demo', 'super_admin', null::int),
      ('ketua.rw', 'Pak Ketua RW', 'ketua_rw', null),
      ('ketua.rt1', 'Pak Ketua RT 01', 'ketua_rt', 1),
      ('ketua.rt2', 'Pak Ketua RT 02', 'ketua_rt', 2),
      ('ketua.rt3', 'Pak Rudi RT 03', 'ketua_rt', 3),
      ('bendahara', 'Pak Hendra Bendahara', 'bendahara', null),
      ('sekretaris', 'Bu Ani Sekretaris', 'sekretaris', null),
      ('koordinator', 'Pak Koordinator Security', 'koordinator_security', null),
      ('security1', 'Pak Joko Security', 'security', null),
      ('security2', 'Pak Slamet Security', 'security', null),
      ('warga', 'Bu Sari', null, null),
      ('calon.warga', 'Calon Warga A3', null, null)
    ) as t(handle, full_name, role, rt_number)
  loop
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      email_change_token_current, phone_change, phone_change_token, reauthentication_token,
      created_at, updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000', pg_temp.demo_kir2_id('user-' || v_acc.handle), 'authenticated', 'authenticated',
      v_acc.handle || '@demo-kir2.test', v_hash, now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_acc.full_name),
      '', '', '', '', '', '', '', '', now(), now()
    ) on conflict (id) do nothing;

    update auth.users set encrypted_password = v_hash where id = pg_temp.demo_kir2_id('user-' || v_acc.handle);

    insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (
      pg_temp.demo_kir2_id('identity-' || v_acc.handle), pg_temp.demo_kir2_id('user-' || v_acc.handle),
      jsonb_build_object('sub', pg_temp.demo_kir2_id('user-' || v_acc.handle)::text, 'email', v_acc.handle || '@demo-kir2.test'),
      'email', pg_temp.demo_kir2_id('user-' || v_acc.handle)::text, now(), now(), now()
    ) on conflict do nothing;

    update public.profiles
    set estate_id = v_estate, full_name = v_acc.full_name,
        privacy_consent_version = '2026-12-v1', privacy_consent_at = now()
    where id = pg_temp.demo_kir2_id('user-' || v_acc.handle);

    if v_acc.role is not null then
      insert into public.user_roles (estate_id, user_id, role, rt_id)
      values (
        v_estate, pg_temp.demo_kir2_id('user-' || v_acc.handle), v_acc.role::public.app_role,
        case when v_acc.rt_number is null then null else pg_temp.demo_kir2_id('rt' || v_acc.rt_number) end
      ) on conflict do nothing;
    end if;
  end loop;
  v_bend := pg_temp.demo_kir2_id('user-bendahara');

  -- Finance setup
  insert into public.cash_accounts (id, estate_id, name, type, bank_name, account_number, account_holder,
                                    is_payment_destination, opening_balance, opening_date)
  values
    (v_cash, v_estate, 'BCA Perumahan KIR 2 (Demo)', 'bank', 'BCA', '0000000000', 'Paguyuban Warga Demo', true, 25000000, v_month - interval '4 months'),
    (v_till, v_estate, 'Kas Tunai Bendahara', 'cash', null, null, null, false, 2500000, v_month - interval '4 months')
  on conflict (id) do nothing;
  update public.estate_settings
  set default_payment_cash_account_id = v_cash, security_post_phone = '6281200000001'
  where estate_id = v_estate and default_payment_cash_account_id is null;
  insert into public.billing_rates (estate_id, bill_type, amount, effective_from, note, created_by)
  values (v_estate, 'ipl', 150000, v_month - interval '4 months', 'Tarif IPL dasar (demo)', v_bend)
  on conflict do nothing;

  -- Households: 24 verified (A-1..A-2, A-4..A-10, B-1..B-10, C-12, D-1..D-4), 1 pending (A-3)
  v_n := 0;
  for v_label in
    select l from unnest(array['A-1','A-2','A-4','A-5','A-6','A-7','A-8','A-9','A-10',
                               'B-1','B-2','B-3','B-4','B-5','B-6','B-7','B-8','B-9','B-10',
                               'C-12','D-1','D-2','D-3','D-4']) as l
  loop
    v_n := v_n + 1;
    v_unit := pg_temp.demo_kir2_id('unit-' || v_label);
    select rt_id into v_rt_id from public.units where id = v_unit;
    v_hh := pg_temp.demo_kir2_id('hh-' || v_label);
    v_head := pg_temp.demo_kir2_id('res-' || v_label || '-head');
    insert into public.households (id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by, verified_by, verified_at)
    values (v_hh, v_estate, v_unit, v_rt_id, 'verified',
            case when v_n % 5 = 0 then 'tenant' else 'owner' end::public.household_occupancy,
            date '2024-01-01' + (v_n * 17), pg_temp.demo_kir2_id('user-warga'), pg_temp.demo_kir2_id('user-ketua.rw'), now())
    on conflict (id) do nothing;
    insert into public.residents (id, estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, gender,
                                  birth_date, residency_status, is_active, joined_at)
    values (v_head, v_estate, v_hh, v_unit, v_rt_id,
            case when v_label = 'C-12' then pg_temp.demo_kir2_id('user-warga') end,
            case when v_label = 'C-12' then 'Bu Sari' else v_first[1 + (v_n % 20)] || ' ' || v_last[1 + ((v_n * 7) % 20)] end,
            'head', case when v_n % 2 = 0 then 'female' else 'male' end::public.gender,
            date '1965-01-01' + (v_n * 211), 'permanent', true, date '2024-01-01' + (v_n * 17))
    on conflict (id) do nothing;
    insert into public.residents (id, estate_id, household_id, unit_id, rt_id, full_name, relationship, gender,
                                  birth_date, residency_status, is_active, joined_at)
    values (pg_temp.demo_kir2_id('res-' || v_label || '-child'), v_estate, v_hh, v_unit, v_rt_id,
            v_first[1 + ((v_n + 5) % 20)] || ' ' || v_last[1 + ((v_n * 7) % 20)],
            'child', case when v_n % 3 = 0 then 'female' else 'male' end::public.gender,
            date '2005-01-01' + (v_n * 97), 'permanent', true, date '2024-01-01' + (v_n * 17))
    on conflict (id) do nothing;
    update public.households set head_resident_id = v_head where id = v_hh and head_resident_id is null;
  end loop;

  v_unit := pg_temp.demo_kir2_id('unit-A-3');
  insert into public.households (id, estate_id, unit_id, rt_id, status, occupancy, move_in_date, submitted_by)
  values (pg_temp.demo_kir2_id('hh-A-3'), v_estate, v_unit, pg_temp.demo_kir2_id('rt1'), 'pending_verification', 'tenant',
          current_date, pg_temp.demo_kir2_id('user-calon.warga'))
  on conflict (id) do nothing;
  insert into public.residents (id, estate_id, household_id, unit_id, rt_id, user_id, full_name, relationship, gender,
                                birth_date, residency_status, is_active)
  values (pg_temp.demo_kir2_id('res-A-3-head'), v_estate, pg_temp.demo_kir2_id('hh-A-3'), v_unit, pg_temp.demo_kir2_id('rt1'),
          pg_temp.demo_kir2_id('user-calon.warga'), 'Calon Warga A3', 'head', 'male', '1992-04-10', 'contract', true)
  on conflict (id) do nothing;
  update public.households set head_resident_id = pg_temp.demo_kir2_id('res-A-3-head')
  where id = pg_temp.demo_kir2_id('hh-A-3') and head_resident_id is null;

  -- IPL bills for the last 3 months: older months mostly paid, the current month mixed.
  v_n := 0;
  for v_label in
    select u.label from public.units u
    join public.households h on h.unit_id = u.id and h.status = 'verified'
    -- Only the units this script created (their id is derived from the label). A unit someone added to the estate
    -- later, through the app or an import, has another id and must be left alone.
    where u.estate_id = v_estate and u.id = pg_temp.demo_kir2_id('unit-' || u.label) order by u.label
  loop
    v_n := v_n + 1;
    v_unit := pg_temp.demo_kir2_id('unit-' || v_label);
    select rt_id, block_id into v_rt_id, v_block from public.units where id = v_unit;
    for v_m in 0..2 loop
      v_period := (v_month - make_interval(months => v_m))::date;
      v_bill := pg_temp.demo_kir2_id('bill-' || v_label || '-' || v_period);
      v_status := case
        when v_m > 0 and (v_n + v_m) % 8 <> 0 then 'paid'
        when v_m > 0 then 'unpaid'
        when v_n % 3 = 0 then 'paid'
        when v_n % 7 = 0 then 'pending_verification'
        else 'unpaid'
      end::public.bill_status;
      insert into public.bills (id, estate_id, unit_id, rt_id, block_id, bill_type, period, description, amount, due_date, status, paid_at)
      values (v_bill, v_estate, v_unit, v_rt_id, v_block, 'ipl', v_period, 'IPL ' || to_char(v_period, 'YYYY-MM'),
              150000, v_period + 9, v_status,
              case when v_status = 'paid' then least(v_period + 5, current_date)::timestamptz end)
      on conflict do nothing;
      -- The unit already has an IPL bill for this month that this script did not create (issued through the app, for
      -- example): leave that bill and everything around it alone.
      if not exists (select 1 from public.bills where id = v_bill) then
        continue;
      end if;

      if v_status in ('paid', 'pending_verification') then
        v_pay := pg_temp.demo_kir2_id('pay-' || v_label || '-' || v_period);
        insert into public.payments (id, estate_id, unit_id, rt_id, submitted_by, method, amount, cash_account_id, status,
                                     reviewed_by, reviewed_at, note)
        values (v_pay, v_estate, v_unit, v_rt_id, pg_temp.demo_kir2_id('user-warga'), 'cash', 150000, v_till,
                case when v_status = 'paid' then 'approved' else 'pending' end::public.payment_status,
                case when v_status = 'paid' then v_bend end,
                case when v_status = 'paid' then least(v_period + 5, current_date)::timestamptz end,
                'Data demo')
        on conflict (id) do nothing;
        insert into public.payment_allocations (id, estate_id, payment_id, bill_id, amount)
        values (pg_temp.demo_kir2_id('alloc-' || v_label || '-' || v_period), v_estate, v_pay, v_bill, 150000)
        on conflict (id) do nothing;
        if v_status = 'paid' then
          insert into public.cash_transactions (id, estate_id, cash_account_id, category_id, direction, amount, trx_date,
                                                description, payment_id, status, created_by)
          select pg_temp.demo_kir2_id('trx-' || v_label || '-' || v_period), v_estate, v_till, c.id, 'in', 150000,
                 least(v_period + 5, current_date), 'IPL ' || v_label || ' ' || to_char(v_period, 'YYYY-MM'), v_pay, 'posted', v_bend
          from public.cash_categories c where c.estate_id = v_estate and c.code = 'ipl'
          on conflict (id) do nothing;
        end if;
      end if;
    end loop;
  end loop;

  -- Monthly estate expenses for the last 3 months
  for v_m in 0..2 loop
    v_period := (v_month - make_interval(months => v_m))::date;
    insert into public.cash_transactions (id, estate_id, cash_account_id, category_id, direction, amount, trx_date, description, status, created_by)
    select pg_temp.demo_kir2_id('exp-' || x.code || '-' || v_period), v_estate, v_cash, c.id, 'out', x.amount,
           least(v_period + x.day, current_date), x.descr || ' ' || to_char(v_period, 'YYYY-MM'), 'posted', v_bend
    from (values
      ('security_salary', 2400000::bigint, 2, 'Gaji security'),
      ('cleaning', 900000::bigint, 4, 'Kebersihan dan angkut sampah'),
      ('utilities', 650000::bigint, 6, 'Listrik dan air fasum')
    ) as x(code, amount, day, descr)
    join public.cash_categories c on c.estate_id = v_estate and c.code = x.code
    on conflict (id) do nothing;
  end loop;

  -- Announcements
  insert into public.announcements (id, author_id, estate_id, title, body_md, category, is_pinned, pinned_at, send_push,
                                    status, published_at)
  select pg_temp.demo_kir2_id('ann-' || a.key), pg_temp.demo_kir2_id('user-sekretaris'), v_estate, a.title, a.body,
         a.category::public.announcement_category, a.pinned, case when a.pinned then now() end, false,
         'published', now() - make_interval(days => a.age)
  from (values
    ('kerja-bakti', 'Kerja bakti Minggu pagi', E'Kerja bakti membersihkan saluran air dan taman.\n\nKumpul pukul 07.00 di pos security. Mohon bawa peralatan masing-masing.', 'event', true, 2),
    ('ipl', 'Pengingat IPL bulan ini', E'Iuran IPL jatuh tempo tanggal 10 setiap bulan.\n\nPembayaran dapat dilakukan lewat aplikasi atau tunai ke bendahara.', 'finance', false, 5),
    ('keamanan', 'Imbauan keamanan malam hari', E'Mohon tamu yang datang setelah pukul 21.00 didaftarkan lewat aplikasi agar security dapat memproses lebih cepat.', 'security', false, 9),
    ('rapat', 'Rapat warga triwulan', E'Rapat warga triwulan diadakan di balai warga.\n\nAgenda: laporan keuangan, program kebersihan, dan pemilihan petugas ronda.', 'general', false, 14)
  ) as a(key, title, body, category, pinned, age)
  on conflict (id) do nothing;

  raise notice 'Demo estate demo-kir2 ready. Sign in as admin@demo-kir2.test or warga@demo-kir2.test.';
end
$demo$;

select password as demo_password, 'admin@demo-kir2.test / warga@demo-kir2.test' as sign_in_as
from pg_temp.demo_kir2_credentials;
