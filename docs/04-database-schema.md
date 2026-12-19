# 04 — Skema Database (Supabase / PostgreSQL 15+)

> DDL di dokumen ini adalah **spesifikasi** yang harus dipecah menjadi file migration (lihat `02-arsitektur.md` §7.2). RLS policy untuk setiap tabel ada di `05-security.md` §4. RPC di `07-api-backend.md`.
> Jika menemukan kesalahan sintaks, perbaiki di migration **dan** di dokumen ini.

## 1. Konvensi

| Aturan | Detail |
|---|---|
| Primary key | `id uuid primary key default gen_random_uuid()` (UUID v4 acak). Tabel log volume tinggi boleh `bigint generated always as identity`. |
| Multi-perumahan | Setiap tabel domain punya `estate_id uuid not null references public.estates(id)`. Tabel anak tetap menyimpan `estate_id` (denormalisasi) agar RLS tidak perlu join. |
| Denormalisasi lokasi | Tabel yang difilter per RT/blok menyimpan `rt_id` (dan `block_id` bila perlu), diisi trigger dari `units`. |
| Waktu | `timestamptz` UTC. `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` + trigger `private.set_updated_at()`. |
| Pembuat | `created_by uuid references auth.users(id) default auth.uid()` (nullable untuk baris yang dibuat sistem/cron). |
| Uang | `bigint` rupiah, `check (amount >= 0)` atau `> 0`. |
| Teks | `text` + `check (char_length(x) <= N)` alih-alih `varchar(N)`. |
| Enum | Postgres `enum` type, nilai bahasa Inggris `snake_case`. Label UI di §2. Menambah nilai: `alter type ... add value` (migration tersendiri). |
| Hapus | Data keuangan/log tidak pernah dihapus (trigger `private.prevent_delete()`). Data konten memakai status/arsip. |
| FK index | **Setiap kolom FK wajib diindeks** (Postgres tidak membuat otomatis). Indeks gabungan yang diawali kolom FK dianggap memenuhi. |
| View | Semua view dibuat `with (security_invoker = true)` agar RLS tabel dasar berlaku. |
| Fungsi helper | Schema `private` (tidak diekspos PostgREST). RPC publik di schema `public` dengan `security definer` + `set search_path = ''` dan nama tabel fully-qualified. |
| **Grant default** | Supabase memberi `ALL` pada tabel `public` ke `anon` & `authenticated`. Migration pertama **wajib**: `revoke all on all tables in schema public from anon; revoke insert, update, delete on all tables in schema public from authenticated;` + `alter default privileges in schema public revoke ...` yang sama. Setiap tabel lalu memberi grant eksplisit: `grant select on t to authenticated` dan, hanya jika ada tulis langsung, `grant insert (kolom…)`/`grant update (kolom…)` per kolom. Tulis lainnya hanya lewat RPC. |
| **Kolom rahasia** | Jangan mengandalkan `revoke select (kolom)` — tidak berlaku selama ada grant SELECT tingkat tabel. Data rahasia (ciphertext NIK/KK, rekening vendor, serial perangkat CCTV) disimpan di **tabel terpisah** (schema `private`, atau tabel `public` dengan RLS khusus) dan dibaca hanya lewat RPC. |

## 2. Enum & Label UI

```sql
create type public.app_role as enum ('super_admin','ketua_rw','ketua_rt','bendahara','sekretaris','koordinator_security','security');
create type public.occupancy_status as enum ('owner_occupied','rented','vacant','renovation','not_handed_over');
create type public.billing_party as enum ('owner','tenant');
create type public.household_status as enum ('pending_verification','verified','rejected','moved_out');
create type public.household_occupancy as enum ('owner','tenant','owner_family','other');
create type public.relationship as enum ('head','husband','wife','child','child_in_law','grandchild','parent','parent_in_law','sibling','other_relative','domestic_worker','other');
create type public.residency_status as enum ('permanent','contract','staying_with','temporary');
create type public.gender as enum ('male','female');
create type public.bill_type as enum ('ipl','levy','asset_rental');
create type public.bill_status as enum ('unpaid','pending_verification','waiver_pending','paid','waived','cancelled');
create type public.payment_method as enum ('transfer','cash','gateway','credit');
create type public.payment_status as enum ('pending','approved','rejected','cancelled');
create type public.cash_account_type as enum ('bank','cash');
create type public.cash_direction as enum ('in','out');
create type public.cash_tx_status as enum ('pending_approval','posted','rejected','void');
create type public.report_category as enum ('cleanliness','security','broken_facility','street_light','drainage','public_order','noise','animal','other');
create type public.report_status as enum ('new','in_progress','resolved','rejected');
create type public.content_visibility as enum ('private','public');
create type public.asset_kind as enum ('item','space');
create type public.asset_condition as enum ('good','fair','damaged','lost');
create type public.loan_status as enum ('requested','approved','rejected','borrowed','returned','cancelled','overdue');
create type public.camera_visibility as enum ('public','internal');
create type public.business_category as enum ('food_beverage','snacks_cakes','services','fashion','crafts','health_beauty','electronics_repair','tutoring','other');
create type public.business_status as enum ('draft','pending_review','active','rejected','inactive');
create type public.panic_type as enum ('general','fire','crime','medical','other');
create type public.panic_status as enum ('active','acknowledged','resolved','false_alarm','cancelled');
create type public.panic_stage as enum ('initial','neighbors','escalation');
create type public.announcement_category as enum ('general','finance','security','event','cleanliness','emergency','other');
create type public.publish_status as enum ('draft','scheduled','published','archived');
create type public.audience_type as enum ('all','rts','blocks','roles');
create type public.shift_status as enum ('scheduled','on_duty','completed','absent','cancelled');
create type public.swap_status as enum ('pending_peer','pending_coordinator','approved','rejected','cancelled');
create type public.event_kind as enum ('board_meeting','community_activity');
create type public.event_category as enum ('sports','gathering','religious','social','community_service','celebration','education','meeting','other');
create type public.event_status as enum ('scheduled','cancelled','completed');
create type public.rsvp_status as enum ('yes','no','maybe');
create type public.series_frequency as enum ('weekly','monthly_by_date','monthly_by_weekday');
create type public.visitor_type as enum ('guest','family','courier','ride_hailing','worker','other');
create type public.visitor_pass_status as enum ('active','used','expired','cancelled');
create type public.visitor_log_status as enum ('awaiting_host','checked_in','checked_out','denied');
create type public.host_decision as enum ('approved','rejected','security_decided');
create type public.facility_type as enum ('park','road','street_light','drainage','security_post','community_hall','field','gate','water_pump','waste_bin','other');
create type public.facility_condition as enum ('good','needs_attention','broken');
create type public.ticket_priority as enum ('low','medium','high','urgent');
create type public.ticket_status as enum ('open','scheduled','in_progress','done','cancelled');
create type public.maintenance_interval as enum ('weekly','monthly','quarterly','semiannual','yearly');
create type public.vendor_category as enum ('cleaning','security','electrical','landscaping','building_repair','waste_collection','water','other');
create type public.vendor_status as enum ('active','inactive','blocked');
create type public.contract_status as enum ('draft','active','expired','terminated');
create type public.poll_type as enum ('single_choice','multiple_choice','yes_no');
create type public.poll_status as enum ('draft','open','closed','cancelled');
create type public.results_visibility as enum ('after_close','live');
create type public.doc_access_level as enum ('residents','board','restricted');
create type public.device_platform as enum ('android','web','ios_pwa');
create type public.voting_right as enum ('occupant','owner');
```

**Pemetaan label (sumber untuk `src/locales/id.json`):**

| Enum | Nilai → Label UI |
|---|---|
| `app_role` | super_admin → Admin Sistem · ketua_rw → Ketua RW · ketua_rt → Ketua RT · bendahara → Bendahara · sekretaris → Sekretaris · koordinator_security → Koordinator Security · security → Security |
| `occupancy_status` | owner_occupied → Dihuni pemilik · rented → Dikontrakkan · vacant → Kosong · renovation → Renovasi · not_handed_over → Belum serah terima |
| `household_status` | pending_verification → Menunggu verifikasi · verified → Terverifikasi · rejected → Ditolak · moved_out → Pindah |
| `household_occupancy` | owner → Pemilik · tenant → Penyewa · owner_family → Keluarga pemilik · other → Lainnya |
| `relationship` | head → Kepala keluarga · husband → Suami · wife → Istri · child → Anak · child_in_law → Menantu · grandchild → Cucu · parent → Orang tua · parent_in_law → Mertua · sibling → Saudara kandung · other_relative → Famili lain · domestic_worker → Asisten rumah tangga · other → Lainnya |
| `residency_status` | permanent → Tetap · contract → Kontrak · staying_with → Ikut tinggal · temporary → Sementara |
| `bill_type` | ipl → IPL · levy → Iuran insidental · asset_rental → Sewa aset |
| `bill_status` | unpaid → Belum bayar · pending_verification → Menunggu verifikasi · waiver_pending → Menunggu persetujuan pembebasan · paid → Lunas · waived → Dibebaskan · cancelled → Dibatalkan |
| `payment_method` | transfer → Transfer bank · cash → Tunai · gateway → Pembayaran online · credit → Saldo deposit |
| `payment_status` | pending → Sedang diperiksa · approved → Disetujui · rejected → Ditolak · cancelled → Dibatalkan |
| `cash_tx_status` | pending_approval → Menunggu persetujuan · posted → Tercatat · rejected → Ditolak · void → Dibatalkan |
| `report_category` | cleanliness → Kebersihan · security → Keamanan · broken_facility → Fasilitas rusak · street_light → Lampu jalan · drainage → Saluran air · public_order → Ketertiban · noise → Kebisingan · animal → Hewan · other → Lainnya |
| `report_status` | new → Baru · in_progress → Diproses · resolved → Selesai · rejected → Ditolak |
| `loan_status` | requested → Diajukan · approved → Disetujui · rejected → Ditolak · borrowed → Dipinjam · returned → Dikembalikan · cancelled → Dibatalkan · overdue → Terlambat |
| `business_category` | food_beverage → Makanan & minuman · snacks_cakes → Kue & camilan · services → Jasa · fashion → Fashion · crafts → Kerajinan · health_beauty → Kesehatan & kecantikan · electronics_repair → Elektronik & servis · tutoring → Les & pendidikan · other → Lainnya |
| `business_status` | draft → Draf · pending_review → Menunggu moderasi · active → Aktif · rejected → Ditolak · inactive → Nonaktif |
| `panic_type` | general → Darurat · fire → Kebakaran · crime → Kejahatan/Pencurian · medical → Darurat medis · other → Lainnya |
| `panic_status` | active → AKTIF · acknowledged → Ditangani · resolved → Selesai · false_alarm → Alarm palsu · cancelled → Dibatalkan |
| `announcement_category` | general → Umum · finance → Keuangan · security → Keamanan · event → Kegiatan · cleanliness → Kebersihan · emergency → Darurat · other → Lainnya |
| `publish_status` | draft → Draf · scheduled → Terjadwal · published → Tayang · archived → Arsip |
| `shift_status` | scheduled → Terjadwal · on_duty → Sedang jaga · completed → Selesai · absent → Tidak hadir · cancelled → Dibatalkan |
| `event_category` | sports → Olahraga · gathering → Pertemuan · religious → Keagamaan · social → Sosial · community_service → Kerja bakti · celebration → Perayaan · education → Edukasi · meeting → Rapat · other → Lainnya |
| `visitor_type` | guest → Tamu · family → Keluarga · courier → Kurir · ride_hailing → Ojek online · worker → Tukang/pekerja · other → Lainnya |
| `visitor_log_status` | awaiting_host → Menunggu tuan rumah · checked_in → Di dalam · checked_out → Sudah keluar · denied → Ditolak |
| `facility_type` | park → Taman · road → Jalan · street_light → Lampu jalan · drainage → Saluran air · security_post → Pos security · community_hall → Balai warga · field → Lapangan · gate → Gerbang · water_pump → Pompa air · waste_bin → Tempat sampah · other → Lainnya |
| `ticket_priority` | low → Rendah · medium → Sedang · high → Tinggi · urgent → Darurat |
| `ticket_status` | open → Terbuka · scheduled → Dijadwalkan · in_progress → Dikerjakan · done → Selesai · cancelled → Dibatalkan |
| `vendor_category` | cleaning → Kebersihan · security → Keamanan · electrical → Listrik · landscaping → Pertamanan · building_repair → Perbaikan bangunan · waste_collection → Pengangkutan sampah · water → Air · other → Lainnya |
| `poll_type` | single_choice → Pilihan tunggal · multiple_choice → Pilihan ganda · yes_no → Setuju/Tidak setuju |
| `doc_access_level` | residents → Semua warga · board → Pengurus · restricted → Terbatas |

## 3. Extensions & Schema

```sql
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_cron;      -- schema cron
create extension if not exists pg_net;       -- schema net
create schema if not exists private;
revoke all on schema private from anon, authenticated;
```

## 4. Tabel Inti (Struktur Perumahan)

```sql
create table public.estates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  short_code text not null unique check (short_code ~ '^[A-Z0-9]{2,8}$'), -- 'KIR2' utk nomor kuitansi
  address text,
  city text,
  timezone text not null default 'Asia/Jakarta',
  logo_path text,
  is_active boolean not null default true,            -- D42: false = pengguna tanpa estate_id di JWT
  deactivated_at timestamptz,                         -- diisi/dikosongkan trigger private.estates_active_sync
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint estates_slug_not_reserved check (slug <> all (private.reserved_estate_slugs()))
  -- reserved: www, app, admin, api, platform, mail, static, assets, auth, supabase (label DNS apex, D41)
);
-- slug = subdomain (`<slug>.satupagar.web.id`). grant update hanya (name, address, city, logo_path) ke authenticated;
-- slug/short_code/timezone/is_active diubah lewat RPC platform atau pemilik database.

-- Admin platform (D41): satu-satunya tabel tanpa estate_id (pengecualian aturan 4). RLS aktif + force, TANPA policy,
-- tanpa grant API. Dibaca lewat public.is_platform_admin(); diisi skrip bootstrap. Trigger platform_admins_guard menolak
-- akun yang punya estate/peran perumahan.
create table public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id)
);

create table public.estate_settings (
  estate_id uuid primary key references public.estates(id) on delete cascade,
  ipl_due_day smallint not null default 10 check (ipl_due_day between 1 and 28),
  ipl_issue_day smallint not null default 1 check (ipl_issue_day between 1 and 28), -- tanggal terbit otomatis (D48); > ipl_due_day berarti tagihan bulan berikutnya
  ipl_auto_issue boolean not null default true,
  installments_enabled boolean not null default false,   -- cicilan IPL (D60)
  installment_min_amount bigint not null default 10000 check (installment_min_amount >= 1),
  installment_max_count smallint not null default 12 check (installment_max_count between 2 and 12),
  unique_code_enabled boolean not null default false,
  late_fee_enabled boolean not null default false,
  late_fee_amount bigint not null default 0 check (late_fee_amount >= 0),
  expense_approval_threshold bigint not null default 2000000,
  voting_right public.voting_right not null default 'occupant',
  panic_neighbor_delay_seconds smallint not null default 10 check (panic_neighbor_delay_seconds between 0 and 60),
  panic_escalation_seconds smallint not null default 60 check (panic_escalation_seconds between 30 and 300),
  panic_max_per_hour smallint not null default 3,
  security_post_phone text,
  visitor_host_timeout_seconds smallint not null default 180,
  default_payment_cash_account_id uuid, -- FK ditambah setelah cash_accounts dibuat
  ipl_payment_cash_account_id uuid references public.cash_accounts(id),  -- D66: tujuan bayar IPL (null = ikut default)
  levy_payment_cash_account_id uuid references public.cash_accounts(id), -- D66: tujuan bayar iuran insidental (null = ikut default)
  privacy_policy_version text not null default '2026-12-v1',
  updated_at timestamptz not null default now()
);

create table public.rts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  number smallint not null check (number between 1 and 99),
  name text,                               -- opsional, mis. 'RT 03'
  is_active boolean not null default true, -- RT nonaktif: tidak bisa diberi blok/rumah baru, riwayat utuh
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, number)
);

create table public.blocks (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  rt_id uuid not null references public.rts(id),
  code text not null check (code ~ '^[A-Z0-9]{1,6}$'),   -- 'C', 'AA'
  name text,
  map_image_path text,                      -- denah blok (bucket media)
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, code)
);
create index blocks_rt_id_idx on public.blocks (rt_id);
-- rt_id berubah hanya lewat RPC move_block_to_rt (D49); UPDATE langsung dibatasi ke name, map_image_path, sort_order.

create table public.units (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  block_id uuid not null references public.blocks(id),
  rt_id uuid not null references public.rts(id),          -- diisi trigger dari blocks.rt_id
  number text not null check (number ~ '^[0-9]{1,4}[A-Z]?$'),  -- '12', '12A'
  label text not null,                                     -- 'C-12', diisi trigger
  occupancy_status public.occupancy_status not null default 'owner_occupied',
  is_billable boolean not null default true,
  billing_party public.billing_party not null default 'owner',
  invite_code_hash text,                                   -- sha256(kode) hex
  invite_code_created_at timestamptz,
  map_x numeric(6,2), map_y numeric(6,2),                  -- posisi % pada denah blok
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, label),
  unique (block_id, number)
);
create index units_estate_rt_idx on public.units (estate_id, rt_id);
create index units_rt_id_idx on public.units (rt_id);
create unique index units_invite_code_hash_uidx on public.units (invite_code_hash) where invite_code_hash is not null;
create index units_label_trgm_idx on public.units using gin (label extensions.gin_trgm_ops);

create table public.unit_owners (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  full_name text not null,
  phone text,
  email text,
  user_id uuid references auth.users(id),
  is_primary boolean not null default true,
  since date,
  until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index unit_owners_unit_idx on public.unit_owners (unit_id) where until is null;
create index unit_owners_user_idx on public.unit_owners (user_id) where user_id is not null;
```

## 5. Identitas, Peran, Warga

```sql
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  estate_id uuid references public.estates(id),          -- null sampai menukar kode rumah/undangan
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text check (phone ~ '^62[0-9]{8,13}$'),
  avatar_path text,
  theme text not null default 'light' check (theme in ('system','light','dark')),
  text_scale numeric(4,3) not null default 1.0 check (text_scale in (1.0, 1.125, 1.25)),
  privacy_consent_version text,
  privacy_consent_at timestamptz,
  claims_version integer not null default 0,              -- dinaikkan saat peran berubah
  anonymized_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_estate_idx on public.profiles (estate_id);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  rt_id uuid references public.rts(id),                  -- wajib utk ketua_rt, null utk peran lain
  granted_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  source_estate_role_id uuid,                            -- D43: terisi bila baris ini dihasilkan peran kustom; null = pemberian langsung
  check (role <> 'ketua_rt' or rt_id is not null),
  check (rt_id is null or role = 'ketua_rt'),
  foreign key (source_estate_role_id, estate_id) references public.estate_roles (id, estate_id) on delete restrict
);
create unique index user_roles_active_uidx on public.user_roles
  (estate_id, user_id, role, coalesce(rt_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where revoked_at is null;
create index user_roles_user_idx on public.user_roles (user_id) where revoked_at is null;
create index user_roles_estate_role_idx on public.user_roles (estate_id, role) where revoked_at is null;
create index user_roles_rt_idx on public.user_roles (rt_id) where rt_id is not null;
create index user_roles_source_idx on public.user_roles (source_estate_role_id) where source_estate_role_id is not null;

-- D43: peran kustom per perumahan. Tulis hanya lewat RPC (07 §2.1b); RLS aktif, SELECT hanya super_admin fresh + aal2 perumahan itu.
create table public.estate_roles (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(name) between 2 and 60 and name = btrim(name)),
  description text check (description is null or char_length(description) between 1 and 300),
  base_roles public.app_role[] not null check (private.estate_role_bundle_valid(base_roles)), -- 1..6 peran berbeda, bukan super_admin
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, estate_id)
);
create unique index estate_roles_name_uidx on public.estate_roles (estate_id, lower(name));

-- Sumber kebenaran siapa memegang peran kustom apa; baris user_roles bertag diturunkan darinya.
create table public.estate_role_assignments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  estate_role_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rt_id uuid references public.rts(id),                  -- hanya bermakna bila paket berisi ketua_rt
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (estate_role_id, user_id),
  foreign key (estate_role_id, estate_id) references public.estate_roles (id, estate_id) on delete cascade
);
create index estate_role_assignments_estate_idx on public.estate_role_assignments (estate_id);
create index estate_role_assignments_user_idx on public.estate_role_assignments (user_id);
create index estate_role_assignments_rt_idx on public.estate_role_assignments (rt_id) where rt_id is not null;

-- D43: penolakan halaman (UI/rute saja; bukan perlindungan data). Hanya menyempitkan tabel bawaan ADMIN_ACCESS.
create table public.estate_page_denies (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  role public.app_role not null check (role <> 'super_admin'),
  path text not null check (path ~ '^/admin(/[a-z0-9-]+)*$' and char_length(path) <= 120
    and path not in ('/admin', '/admin/pengaturan/peran')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (estate_id, role, path)
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),           -- trigger dari units
  status public.household_status not null default 'pending_verification',
  occupancy public.household_occupancy not null,
  head_resident_id uuid,                                    -- FK deferrable di bawah
  voting_delegate_resident_id uuid,
  kk_number_masked text,                                    -- ciphertext & hash di private.household_identities (§5a)
  move_in_date date,
  move_out_date date,
  submitted_by uuid references auth.users(id),
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index households_unit_idx on public.households (unit_id);
create index households_estate_status_idx on public.households (estate_id, status);
create index households_rt_status_idx on public.households (rt_id, status);
create index households_unit_active_idx on public.households (unit_id, move_in_date) where status = 'verified';

create table public.residents (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  household_id uuid not null references public.households(id),
  unit_id uuid not null references public.units(id),       -- trigger
  rt_id uuid not null references public.rts(id),           -- trigger
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  nickname text,
  relationship public.relationship not null,
  gender public.gender,
  birth_date date check (birth_date > '1900-01-01'),
  phone text check (phone ~ '^62[0-9]{8,13}$'),
  religion text,
  occupation text,
  residency_status public.residency_status not null default 'permanent',
  nik_masked text,                                          -- '3275••••••••0012'; ciphertext & hash di private.resident_identities (§5a)
  is_active boolean not null default true,
  joined_at date,
  left_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index residents_household_idx on public.residents (household_id) where is_active;
create index residents_unit_idx on public.residents (unit_id) where is_active;
create index residents_estate_rt_idx on public.residents (estate_id, rt_id) where is_active;
create unique index residents_user_active_uidx on public.residents (user_id) where user_id is not null and is_active;
create index residents_name_trgm_idx on public.residents using gin (full_name extensions.gin_trgm_ops);
create unique index residents_one_head_uidx on public.residents (household_id) where relationship = 'head' and is_active;

alter table public.households
  add constraint households_head_fk foreign key (head_resident_id) references public.residents(id) deferrable initially deferred,
  add constraint households_delegate_fk foreign key (voting_delegate_resident_id) references public.residents(id) deferrable initially deferred;
create index households_head_idx on public.households (head_resident_id);
create index households_delegate_idx on public.households (voting_delegate_resident_id);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  household_id uuid not null references public.households(id),
  resident_id uuid not null references public.residents(id),
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  used_by uuid references auth.users(id),
  revoked_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index household_invites_household_idx on public.household_invites (household_id);
create index household_invites_resident_idx on public.household_invites (resident_id);

-- §5a. Rahasia identitas — schema PRIVATE (tidak diekspos PostgREST, tidak ada grant ke anon/authenticated).
-- Hanya diakses oleh RPC security definer set_resident_identity / reveal_resident_identity dkk. (05-security §5)
create table private.resident_identities (
  resident_id uuid primary key references public.residents(id),
  nik_enc bytea not null,                    -- pgp_sym_encrypt, kunci di Vault
  nik_hash text not null,                    -- HMAC-SHA256 hex
  is_active boolean not null default true,   -- disinkron trigger dari residents.is_active
  updated_at timestamptz not null default now()
);
create unique index resident_identities_hash_active_uidx on private.resident_identities (nik_hash) where is_active;

create table private.household_identities (
  household_id uuid primary key references public.households(id),
  kk_enc bytea not null,
  kk_hash text not null,
  is_active boolean not null default true,   -- true selama household pending_verification/verified
  updated_at timestamptz not null default now()
);
create unique index household_identities_hash_active_uidx on private.household_identities (kk_hash) where is_active;

create table public.invite_attempts (               -- rate limit penukaran kode rumah
  id bigint generated always as identity primary key,
  user_id uuid,
  ip inet,
  success boolean not null,
  attempted_at timestamptz not null default now()
);
create index invite_attempts_user_time_idx on public.invite_attempts (user_id, attempted_at desc);
create index invite_attempts_ip_time_idx on public.invite_attempts (ip, attempted_at desc);
```

### 5.x Pendaftaran warga oleh pengurus (D63, T1.33)
Tabel di schema `private` (RLS aktif tanpa policy, hak `anon`/`authenticated` dicabut; diakses hanya lewat fungsi `security definer`):
```sql
create table private.resident_registrations_pending (  -- jembatan prepare -> buat akun auth -> finish, kedaluwarsa 10 menit
  email text primary key, nonce uuid not null unique default gen_random_uuid(),
  estate_id uuid not null references public.estates(id), unit_id uuid not null references public.units(id),
  inviter_id uuid not null references auth.users(id), full_name text not null, phone text not null,
  occupancy public.household_occupancy not null, expires_at timestamptz not null default now() + interval '10 minutes');
create table private.resident_activations (  -- satu baris per tautan; plaintext token tidak pernah disimpan
  id uuid primary key default gen_random_uuid(), estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id) on delete cascade, unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id), token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
  expires_at timestamptz not null, used_at timestamptz, revoked_at timestamptz);
```
Akun yang tautannya belum pernah dipakai (`used_at is null` di semua barisnya) disebut *menunggu aktivasi*.

## 6. Notifikasi, Perangkat, Audit, Sistem

```sql
create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid references public.estates(id),
  token text not null unique,
  platform public.device_platform not null,
  app_version text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  disabled_at timestamptz                                  -- diisi jika FCM balas UNREGISTERED
);
create index device_tokens_user_idx on public.device_tokens (user_id) where disabled_at is null;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,      -- 'panic','billing','payment','announcement','visitor','report','loan','event','poll','security','system'
  title text not null,
  body text not null,
  link text,                   -- rute aplikasi, mis. '/tagihan'
  data jsonb not null default '{}',
  priority text not null default 'normal' check (priority in ('normal','high','critical')),
  read_at timestamptz,
  push_requested boolean not null default true,
  push_sent_at timestamptz,
  push_error text,
  created_at timestamptz not null default now()
);
create index notifications_user_created_idx on public.notifications (user_id, created_at desc, id);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_estate_idx on public.notifications (estate_id);

create table public.notification_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  push_enabled boolean not null default true,
  primary key (user_id, category),
  check (category not in ('panic','billing') or push_enabled)   -- tidak bisa dimatikan
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  estate_id uuid,
  actor_id uuid,
  action text not null,           -- 'insert'|'update'|'delete'|'rpc:<nama>'
  table_name text,
  record_id uuid,
  old_data jsonb,
  new_data jsonb,                 -- kolom terenkripsi & hash DIBUANG sebelum disimpan
  created_at timestamptz not null default now()
);
create index audit_logs_estate_time_idx on public.audit_logs (estate_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);
create index audit_logs_estate_table_time_idx on public.audit_logs (estate_id, table_name, created_at desc);  -- filter tabel di /admin/audit

create table public.sensitive_access_logs (
  id bigint generated always as identity primary key,
  estate_id uuid not null,
  actor_id uuid not null,
  resident_id uuid,
  household_id uuid,
  field text not null check (field in ('nik','kk_number')),
  reason_code text not null check (reason_code in ('cover_letter','data_verification','kelurahan_request','other')),
  reason_text text,
  success boolean not null,
  failure_reason text,
  ip inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index sensitive_access_logs_estate_time_idx on public.sensitive_access_logs (estate_id, created_at desc);
create index sensitive_access_logs_resident_idx on public.sensitive_access_logs (resident_id);
create index sensitive_access_logs_actor_idx on public.sensitive_access_logs (actor_id, created_at desc);

-- Log ekspor massal (migration 20261214010100). Terisi hanya lewat RPC log_data_export; RLS: SELECT super_admin + aal2.
create table public.data_export_logs (
  id bigint generated always as identity primary key,
  estate_id uuid not null references public.estates(id),
  actor_id uuid not null references auth.users(id),
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),   -- residents_excel | finance_excel | finance_pdf | compliance_excel | compliance_pdf
  row_count integer not null check (row_count between 0 and 1000000),
  created_at timestamptz not null default now()
);
create index data_export_logs_estate_time_idx on public.data_export_logs (estate_id, created_at desc);
create index data_export_logs_actor_time_idx on public.data_export_logs (actor_id, created_at desc);

-- Perangkat login yang pernah terlihat (migration 20261214010200), schema private, tanpa grant ke klien.
-- Hanya label kasar dan hash-nya; IP dan user agent mentah tidak disimpan.
create table private.login_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  fingerprint text not null,            -- sha256(label)
  estate_id uuid not null references public.estates(id),
  label text not null,                  -- mis. 'Chrome di Windows'
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  is_baseline boolean not null default false,   -- perangkat pertama akun (diam-diam)
  alert boolean not null default false,         -- perangkat baru pada akun pengurus/security/super_admin
  primary key (user_id, fingerprint)
);
-- private.login_device_scan_state (kursor pemindaian), private.retired_attendance_photos (antrean hapus foto absensi)

create table public.job_runs (
  id bigint generated always as identity primary key,
  job_name text not null,
  estate_id uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','success','failed')),
  rows_affected integer,
  error text
);
create index job_runs_name_time_idx on public.job_runs (job_name, started_at desc);
create index job_runs_estate_time_idx on public.job_runs (estate_id, started_at desc) where estate_id is not null;
-- Kegagalan satu perumahan/baris dalam job lintas-perumahan dicatat sebagai baris `failed` dengan estate_id
-- (private.log_estate_job_failure, maks 1 baris per job+perumahan+pesan per 30 menit). RLS: super_admin membaca baris
-- perumahannya sendiri saja. Retensi 90 hari (job_runs_retention).

create table public.app_config (            -- konfigurasi global (bukan per estate)
  key text primary key,                     -- 'min_android_version_code', 'latest_android_version'
  value jsonb not null,
  updated_at timestamptz not null default now()
);
```

## 7. Keuangan & E-IPL

```sql
create table public.cash_accounts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),   -- keuangan terpusat: tidak ada kas RT (D24)
  name text not null,
  type public.cash_account_type not null,
  bank_name text,
  account_number text,
  account_holder text,
  is_payment_destination boolean not null default false, -- ditampilkan ke warga saat bayar
  opening_balance bigint not null default 0,
  opening_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type = 'cash' or (bank_name is not null and account_number is not null))
);
create index cash_accounts_estate_idx on public.cash_accounts (estate_id);
alter table public.estate_settings add constraint estate_settings_cash_fk
  foreign key (default_payment_cash_account_id) references public.cash_accounts(id);
create index estate_settings_cash_idx on public.estate_settings (default_payment_cash_account_id);

create table public.cash_categories (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  direction public.cash_direction not null,
  code text,                                 -- kategori sistem: 'ipl','levy','asset_rental','maintenance'
  name text not null,
  is_system boolean not null default false,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  unique (estate_id, direction, name)
);
create unique index cash_categories_code_uidx on public.cash_categories (estate_id, code) where code is not null;

create table public.billing_components (       -- D45
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  code text not null,                          -- 'ipl' = komponen bawaan "IPL (belum dirinci)"; lainnya 'k' + 8 hex
  name text not null check (char_length(btrim(name)) between 2 and 60),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (estate_id, code)
);
create unique index billing_components_estate_name_uidx on public.billing_components (estate_id, lower(name));
-- Trigger: estates (after insert) membuat komponen 'ipl'; maksimal 12 komponen dijaga RPC.

create table public.billing_rates (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_type public.bill_type not null default 'ipl' check (bill_type = 'ipl'),
  component_id uuid not null references public.billing_components(id),   -- trigger mengisi komponen 'ipl' bila kosong
  amount bigint not null check (amount > 0),
  effective_from date not null check (extract(day from effective_from) = 1),
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (estate_id, component_id, effective_from)
);

create table public.bill_items (                -- D45: rincian komponen satu tagihan IPL (salinan saat terbit)
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_id uuid not null references public.bills(id),
  component_id uuid not null references public.billing_components(id),
  name text not null,
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (bill_id, component_id)               -- jumlah item = bills.amount; tagihan lama tidak punya item
);

create table public.unit_component_exemptions ( -- D45: rumah dibebaskan dari komponen tertentu
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  component_id uuid not null references public.billing_components(id),
  valid_from date not null check (extract(day from valid_from) = 1),
  valid_until date check (valid_until is null or extract(day from valid_until) = 1),   -- inklusif; null = tanpa batas
  reason text not null check (char_length(btrim(reason)) >= 5),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users(id),
  check (valid_until is null or valid_until >= valid_from)
);
-- Komponen berlaku bagi rumah U pada periode P: aktif, punya tarif ber-effective_from <= P, dan tidak ada pengecualian
-- (revoked_at null, valid_from <= P, valid_until null atau >= P). Fungsi: private.unit_bill_components().

create table public.ai_check_settings (        -- D46: satu baris per perumahan; kunci API ada di Vault, bukan di sini
  estate_id uuid primary key references public.estates(id),
  enabled boolean not null default false,
  model text not null default 'gemini/gemini-3.1-flash-lite' check (char_length(model) between 1 and 100),
  key_hint text,                                -- 4 karakter terakhir kunci
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

create table public.payment_proof_checks (      -- D46: antrean + hasil pengecekan AI, satu baris per pembayaran
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  payment_id uuid not null unique references public.payments(id),
  status text not null default 'queued' check (status in ('queued','running','valid','review','failed','skipped')),
  attempts smallint not null default 0,         -- naik saat diklaim; maksimal 3
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,                        -- 'running' lebih dari 5 menit dianggap macet dan diklaim ulang
  reason text,
  result jsonb,                                 -- bacaan AI yang sudah divalidasi (nominal, bank, tanggal, penerima, catatan) + `judgement`: penjelasan singkat AI (maks 600 karakter, teks biasa; tidak memengaruhi putusan)
  model text,
  usage jsonb,                                  -- token
  checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.levies (                 -- iuran insidental
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  description text,
  amount bigint not null check (amount > 0),
  due_date date not null,
  audience_rt_ids uuid[],                    -- null = semua RT
  cash_account_id uuid references public.cash_accounts(id),  -- D66: tujuan bayar iuran ini (null = ikut pengaturan); harus rekening perumahan yang sama
  status public.publish_status not null default 'draft',
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index levies_estate_status_idx on public.levies (estate_id, status);
create index levies_cash_idx on public.levies (cash_account_id);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),          -- trigger
  block_id uuid not null references public.blocks(id),    -- trigger
  bill_type public.bill_type not null,
  period date check (period is null or extract(day from period) = 1),  -- wajib utk ipl
  levy_id uuid references public.levies(id),
  asset_loan_id uuid,                                      -- FK setelah asset_loans
  description text,
  amount bigint not null check (amount >= 0),
  due_date date not null,
  status public.bill_status not null default 'unpaid',
  paid_at timestamptz,
  paid_amount bigint not null default 0 check (paid_amount between 0 and amount),  -- total alokasi disetujui (D60); lunas bila = amount
  waived_reason text,
  waived_by uuid references auth.users(id),
  waive_approved_by uuid references auth.users(id),
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (bill_type <> 'ipl' or period is not null),
  check (bill_type <> 'levy' or levy_id is not null),
  check (bill_type <> 'asset_rental' or asset_loan_id is not null)
);
create unique index bills_ipl_unit_period_uidx on public.bills (unit_id, period)
  where bill_type = 'ipl' and status <> 'cancelled';
create unique index bills_levy_unit_uidx on public.bills (unit_id, levy_id)
  where levy_id is not null and status <> 'cancelled';
create index bills_unit_status_idx on public.bills (unit_id, status, period);
create index bills_estate_period_status_idx on public.bills (estate_id, bill_type, period, status);
create index bills_rt_period_idx on public.bills (rt_id, period);
create index bills_block_period_idx on public.bills (block_id, period);
create index bills_estate_open_due_idx on public.bills (estate_id, due_date) where status in ('unpaid','pending_verification','waiver_pending');
create index bills_levy_idx on public.bills (levy_id) where levy_id is not null;
create index bills_asset_loan_idx on public.bills (asset_loan_id) where asset_loan_id is not null;
create index bills_waived_by_idx on public.bills (waived_by) where waived_by is not null;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  submitted_by uuid references auth.users(id),
  method public.payment_method not null,
  amount bigint not null check (amount > 0),
  unique_code smallint check (unique_code between 0 and 999),
  transfer_date date,
  sender_bank text,
  proof_paths text[] not null default '{}',
  cash_account_id uuid references public.cash_accounts(id),   -- rekening/kas tujuan
  status public.payment_status not null default 'pending',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  gateway_provider text,                    -- Fase 5
  gateway_ref text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (method <> 'transfer' or cardinality(proof_paths) between 1 and 3),
  check (status <> 'rejected' or rejection_reason is not null)
);
create index payments_estate_status_created_idx on public.payments (estate_id, status, created_at);
create index payments_unit_created_idx on public.payments (unit_id, created_at desc);
create index payments_rt_status_idx on public.payments (rt_id, status);
create index payments_cash_account_idx on public.payments (cash_account_id);
create index payments_submitted_by_idx on public.payments (submitted_by);
create index payments_reviewed_by_idx on public.payments (reviewed_by);
create unique index payments_gateway_ref_uidx on public.payments (gateway_provider, gateway_ref) where gateway_ref is not null;

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  payment_id uuid not null references public.payments(id),
  bill_id uuid not null references public.bills(id),
  amount bigint not null check (amount > 0),
  unique (payment_id, bill_id)
);
create index payment_allocations_bill_idx on public.payment_allocations (bill_id);

create table public.bill_installment_plans (   -- rencana cicilan per tagihan (D60); dicatat, tidak ditegakkan server
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_id uuid not null references public.bills(id),
  unit_id uuid not null references public.units(id),
  mode text not null check (mode in ('flexible', 'fixed')),
  installment_count smallint check (installment_count between 2 and 12),  -- wajib bila fixed
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  cancelled_reason text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- unique (bill_id) where status = 'active'; trigger bills_paid_amount_sync menjaga paid_amount = Σ alokasi disetujui.

create table public.unit_credits (           -- buku saldo deposit per rumah (+ masuk, − dipakai)
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  amount bigint not null check (amount <> 0),
  source_payment_id uuid references public.payments(id),
  applied_payment_id uuid references public.payments(id),
  note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index unit_credits_unit_idx on public.unit_credits (unit_id);
create index unit_credits_source_idx on public.unit_credits (source_payment_id);
create index unit_credits_applied_idx on public.unit_credits (applied_payment_id);

create table public.number_sequences (
  estate_id uuid not null references public.estates(id),
  scope text not null,                       -- 'receipt:2026'
  last_value bigint not null default 0,
  primary key (estate_id, scope)
);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  payment_id uuid not null unique references public.payments(id),
  unit_id uuid not null references public.units(id),
  number text not null,                      -- 'KIR2/IPL/2026/12/00123'
  public_code text not null unique,          -- 10 char base32 acak utk QR verifikasi
  issued_at timestamptz not null default now(),
  issued_by uuid references auth.users(id),
  snapshot jsonb not null,                   -- {estate, unit_label, payer_name, items:[{period,label,amount}], total, method, verifier_name}
  voided_at timestamptz,
  void_reason text,
  unique (estate_id, number)
);
create index receipts_unit_idx on public.receipts (unit_id, issued_at desc);

create table public.cash_transactions (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  cash_account_id uuid not null references public.cash_accounts(id),
  category_id uuid not null references public.cash_categories(id),
  direction public.cash_direction not null,
  amount bigint not null check (amount > 0),
  trx_date date not null,
  description text not null check (char_length(description) <= 500),
  attachment_paths text[] not null default '{}',
  payment_id uuid references public.payments(id),
  vendor_id uuid,                            -- FK setelah vendors
  maintenance_ticket_id uuid,                -- FK setelah maintenance_tickets
  status public.cash_tx_status not null default 'posted',
  is_reclassification boolean not null default false,  -- pasangan in/out kas sama (pemakaian deposit); net 0
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  void_reason text,
  voided_by uuid references auth.users(id),
  voided_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'void' or void_reason is not null)
);
create index cash_tx_account_date_idx on public.cash_transactions (cash_account_id, trx_date desc) where status = 'posted';
create index cash_tx_estate_date_idx on public.cash_transactions (estate_id, trx_date desc);
create index cash_tx_category_idx on public.cash_transactions (category_id);
create index cash_tx_pending_idx on public.cash_transactions (estate_id) where status = 'pending_approval';
create unique index cash_tx_payment_cat_uidx on public.cash_transactions (payment_id, category_id, direction) where payment_id is not null and status <> 'void';
create index cash_tx_payment_idx on public.cash_transactions (payment_id) where payment_id is not null;
create index cash_tx_vendor_idx on public.cash_transactions (vendor_id) where vendor_id is not null;
create index cash_tx_ticket_idx on public.cash_transactions (maintenance_ticket_id) where maintenance_ticket_id is not null;

create table public.finance_periods (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  period date not null check (extract(day from period) = 1),
  closed_at timestamptz not null default now(),
  closed_by uuid not null references auth.users(id),
  report_document_id uuid,                   -- FK setelah documents
  summary jsonb not null,                    -- saldo awal/akhir per kas saat ditutup
  unique (estate_id, period)
);

create table public.payment_gateway_events (   -- Fase 5
  id uuid primary key default gen_random_uuid(),
  estate_id uuid references public.estates(id),
  provider text not null,
  provider_event_id text not null,
  payment_id uuid references public.payments(id),
  payload jsonb not null,
  signature_valid boolean not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  error text,
  unique (provider, provider_event_id)
);
create index pge_payment_idx on public.payment_gateway_events (payment_id);
```

## 8. Laporan Warga

```sql
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid references public.units(id),
  rt_id uuid references public.rts(id),
  reporter_id uuid not null references auth.users(id),
  category public.report_category not null,
  title text not null check (char_length(title) between 5 and 120),
  description text not null check (char_length(description) <= 2000),
  location_text text,
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 5),
  visibility public.content_visibility not null default 'private',
  status public.report_status not null default 'new',
  assigned_to uuid references auth.users(id),
  maintenance_ticket_id uuid,               -- FK setelah maintenance_tickets
  resolution_note text,
  rejection_reason text,
  rating smallint check (rating between 1 and 5),
  rating_comment text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (category not in ('public_order','noise') or visibility = 'private')
);
create index reports_estate_status_created_idx on public.reports (estate_id, status, created_at desc);
create index reports_rt_status_idx on public.reports (rt_id, status);
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);
create index reports_unit_idx on public.reports (unit_id);
create index reports_assigned_idx on public.reports (assigned_to) where assigned_to is not null;
create index reports_ticket_idx on public.reports (maintenance_ticket_id) where maintenance_ticket_id is not null;
create index reports_public_idx on public.reports (estate_id, created_at desc) where visibility = 'public';

create table public.report_comments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  report_id uuid not null references public.reports(id),
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(body) <= 1000),
  is_internal boolean not null default false,          -- hanya pengurus
  created_at timestamptz not null default now()
);
create index report_comments_report_idx on public.report_comments (report_id, created_at);
create index report_comments_author_idx on public.report_comments (author_id);

create table public.report_events (                     -- timeline status
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  report_id uuid not null references public.reports(id),
  actor_id uuid references auth.users(id),
  from_status public.report_status,
  to_status public.report_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index report_events_report_idx on public.report_events (report_id, created_at);
create index report_events_actor_idx on public.report_events (actor_id);
```

## 9. Aset & Peminjaman

```sql
create table public.assets (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  kind public.asset_kind not null,
  category text,                            -- bebas: 'Tenda', 'Kursi', 'Audio', 'Ruangan'
  description text,
  photo_paths text[] not null default '{}',
  total_quantity integer not null default 1 check (total_quantity >= 1),
  condition public.asset_condition not null default 'good',
  storage_location text,
  is_borrowable boolean not null default true,
  requires_approval boolean not null default true,
  max_days smallint not null default 3 check (max_days between 1 and 30),
  rental_fee bigint not null default 0 check (rental_fee >= 0),   -- per peminjaman
  deposit bigint not null default 0 check (deposit >= 0),
  pic_user_id uuid references auth.users(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'space' or total_quantity = 1)
);
create index assets_estate_active_idx on public.assets (estate_id) where is_active;
create index assets_pic_idx on public.assets (pic_user_id);

create table public.asset_loans (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  asset_id uuid not null references public.assets(id),
  unit_id uuid not null references public.units(id),
  borrower_id uuid not null references auth.users(id),
  quantity integer not null default 1 check (quantity >= 1),
  start_at timestamptz not null,
  end_at timestamptz not null,
  purpose text not null,
  event_id uuid,                             -- FK setelah events
  status public.loan_status not null default 'requested',
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  rejection_reason text,
  handover_at timestamptz,
  handover_by uuid references auth.users(id),
  handover_condition public.asset_condition,
  handover_photo_paths text[] not null default '{}',
  returned_at timestamptz,
  received_by uuid references auth.users(id),
  return_condition public.asset_condition,
  return_photo_paths text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);
create index asset_loans_asset_range_gist on public.asset_loans
  using gist (asset_id, tstzrange(start_at, end_at, '[)'))
  where status in ('approved','borrowed','overdue');
create index asset_loans_estate_status_idx on public.asset_loans (estate_id, status, start_at);
create index asset_loans_borrower_idx on public.asset_loans (borrower_id, created_at desc);
create index asset_loans_unit_idx on public.asset_loans (unit_id);
create index asset_loans_event_idx on public.asset_loans (event_id) where event_id is not null;
create index asset_loans_open_end_idx on public.asset_loans (end_at) where status = 'borrowed';
alter table public.bills add constraint bills_asset_loan_fk foreign key (asset_loan_id) references public.asset_loans(id);
```

## 10. CCTV & UMKM

```sql
create table public.cctv_cameras (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  location_text text,
  block_id uuid references public.blocks(id),
  visibility public.camera_visibility not null default 'internal',
  device_serial text,                        -- hanya pengurus (lihat RLS kolom via view)
  channel_no smallint,
  app_link text,                             -- deep link / intent Hik-Connect
  web_link text,
  stream_url text,                           -- cadangan untuk Fase 5 (HLS/WebRTC), belum dipakai
  stream_mode text,                          -- D57: 'embed' atau 'gateway'; null = tanpa tayangan langsung
  stream_host text,                          -- nama domain atau IPv4; alamat selalu https://
  stream_port integer,                       -- 1..65535, kosong = 443
  stream_path text,                          -- hanya embed: diawali '/', tanpa spasi, '#', '@'
  stream_gateway text,                       -- hanya gateway: 'go2rtc' atau 'mediamtx'
  stream_name text,                          -- hanya gateway: nama siaran ^[A-Za-z0-9._-]{1,100}$
  thumbnail_path text,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cctv_estate_vis_idx on public.cctv_cameras (estate_id, visibility) where is_active;
create index cctv_block_idx on public.cctv_cameras (block_id);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  owner_id uuid not null references auth.users(id),
  unit_id uuid not null references public.units(id),
  name text not null check (char_length(name) between 2 and 80),
  category public.business_category not null,
  description text check (char_length(description) <= 1000),
  logo_path text,
  photo_paths text[] not null default '{}',
  whatsapp text not null check (whatsapp ~ '^62[0-9]{8,13}$'),
  instagram text,
  open_hours text,
  delivers boolean not null default false,
  status public.business_status not null default 'draft',
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  search tsvector generated always as (
    to_tsvector('simple', coalesce(name,'') || ' ' || coalesce(description,''))) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (cardinality(photo_paths) + case when logo_path is null then 0 else 1 end <= 5)
);
create index businesses_estate_status_cat_idx on public.businesses (estate_id, status, category);
create index businesses_owner_idx on public.businesses (owner_id);
create index businesses_unit_idx on public.businesses (unit_id);
create index businesses_search_idx on public.businesses using gin (search);

create table public.business_products (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  description text check (description is null or char_length(btrim(description)) between 1 and 500),   -- D61
  price bigint check (price >= 0),
  price_is_starting boolean not null default false,
  photo_path text,
  is_available boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index business_products_business_idx on public.business_products (business_id, sort_order);
```

FK rumah dan produk mencocokkan `estate_id`. Batas 30 produk dijaga dengan mengunci baris usaha saat menambah produk. Perubahan katalog (termasuk deskripsi produk) menunggu moderasi ulang, sedangkan ketersediaan produk dapat berubah saat usaha aktif.

## 11. Panic Button

```sql
create table public.panic_events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  block_id uuid not null references public.blocks(id),
  rt_id uuid not null references public.rts(id),
  triggered_by uuid not null references auth.users(id),
  type public.panic_type not null default 'general',
  status public.panic_status not null default 'active',
  lat double precision, lng double precision, accuracy_m real,
  triggered_at timestamptz not null default now(),
  cancel_window_ends_at timestamptz not null,
  neighbors_notified_at timestamptz,
  escalated_at timestamptz,
  acknowledged_by uuid references auth.users(id),
  acknowledged_at timestamptz,
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz,
  resolution_note text,
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz not null default now(),
  check (status not in ('resolved','false_alarm') or resolution_note is not null)
);
create index panic_events_open_idx on public.panic_events (estate_id, triggered_at) where status in ('active','acknowledged');
create index panic_events_estate_time_idx on public.panic_events (estate_id, triggered_at desc);
create index panic_events_trigger_user_idx on public.panic_events (triggered_by, triggered_at desc);
create index panic_events_unit_idx on public.panic_events (unit_id);
create index panic_events_block_idx on public.panic_events (block_id);
create index panic_events_rt_idx on public.panic_events (rt_id);
create index panic_events_ack_idx on public.panic_events (acknowledged_by) where acknowledged_by is not null;
create index panic_events_resolved_by_idx on public.panic_events (resolved_by) where resolved_by is not null;

create table public.panic_recipients (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  panic_event_id uuid not null references public.panic_events(id),
  user_id uuid not null references auth.users(id),
  stage public.panic_stage not null,
  notified_at timestamptz not null default now(),
  push_sent_count smallint not null default 0,
  push_error text,
  seen_at timestamptz,
  unique (panic_event_id, user_id)
);
create index panic_recipients_user_idx on public.panic_recipients (user_id, notified_at desc);

create table public.panic_event_logs (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  panic_event_id uuid not null references public.panic_events(id),
  actor_id uuid references auth.users(id),
  action text not null,     -- 'triggered','type_changed','cancelled','neighbors_notified','escalated','acknowledged','resolved','false_alarm','note'
  note text,
  created_at timestamptz not null default now()
);
create index panic_event_logs_event_idx on public.panic_event_logs (panic_event_id, created_at);
create index panic_event_logs_actor_idx on public.panic_event_logs (actor_id);
```

## 12. Pengumuman

```sql
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  author_id uuid not null references auth.users(id) default auth.uid(),
  title text not null check (char_length(title) between 3 and 120),
  body_md text not null check (char_length(body_md) <= 20000),
  category public.announcement_category not null default 'general',
  audience_type public.audience_type not null default 'all',
  audience_rt_ids uuid[] not null default '{}',
  audience_block_ids uuid[] not null default '{}',
  audience_roles public.app_role[] not null default '{}',
  attachment_paths text[] not null default '{}' check (cardinality(attachment_paths) <= 5),
  is_pinned boolean not null default false,
  pinned_at timestamptz,
  send_push boolean not null default true,
  status public.publish_status not null default 'draft',
  publish_at timestamptz,
  published_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (audience_type <> 'rts' or cardinality(audience_rt_ids) > 0),
  check (audience_type <> 'blocks' or cardinality(audience_block_ids) > 0),
  check (audience_type <> 'roles' or cardinality(audience_roles) > 0)
);
create index announcements_feed_idx on public.announcements (estate_id, published_at desc) where status = 'published';
create index announcements_scheduled_idx on public.announcements (publish_at) where status = 'scheduled';
create index announcements_pinned_idx on public.announcements (estate_id) where is_pinned and status = 'published';
create index announcements_rt_gin on public.announcements using gin (audience_rt_ids);
create index announcements_block_gin on public.announcements using gin (audience_block_ids);
create index announcements_author_idx on public.announcements (author_id);

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index announcement_reads_user_idx on public.announcement_reads (user_id);
```

## 13. Jadwal Security

```sql
create table public.security_posts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  phone text,
  lat double precision, lng double precision,
  is_active boolean not null default true,
  unique (estate_id, name)
);

create table public.shift_templates (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,                        -- 'Pagi','Siang','Malam'
  start_time time not null,
  end_time time not null,                    -- end < start = melewati tengah malam
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  unique (estate_id, name)
);

create table public.security_shifts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  user_id uuid not null references auth.users(id),
  post_id uuid references public.security_posts(id),
  template_id uuid references public.shift_templates(id),
  shift_date date not null,                  -- tanggal mulai shift (lokal)
  start_at timestamptz not null,
  end_at timestamptz not null,
  status public.shift_status not null default 'scheduled',
  check_in_at timestamptz,
  check_in_photo_path text,
  check_in_lat double precision, check_in_lng double precision,
  is_late boolean not null default false,
  check_out_at timestamptz,
  check_out_photo_path text,
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint security_shifts_no_overlap exclude using gist
    (user_id with =, tstzrange(start_at, end_at, '[)') with &&) where (status <> 'cancelled')
);
create index security_shifts_active_gist on public.security_shifts
  using gist (estate_id, tstzrange(start_at, end_at, '[)')) where status in ('scheduled','on_duty');
create index security_shifts_user_date_idx on public.security_shifts (user_id, shift_date);
create index security_shifts_estate_date_idx on public.security_shifts (estate_id, shift_date);
create index security_shifts_post_idx on public.security_shifts (post_id);
create index security_shifts_template_idx on public.security_shifts (template_id);

create table public.shift_swap_requests (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  shift_id uuid not null references public.security_shifts(id),
  requester_id uuid not null references auth.users(id),
  target_user_id uuid not null references auth.users(id),
  target_shift_id uuid references public.security_shifts(id),   -- null = alih tugas, bukan tukar
  reason text,
  status public.swap_status not null default 'pending_peer',
  peer_decided_at timestamptz,
  coordinator_id uuid references auth.users(id),
  coordinator_decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index shift_swaps_shift_idx on public.shift_swap_requests (shift_id);
create index shift_swaps_target_shift_idx on public.shift_swap_requests (target_shift_id);
create index shift_swaps_requester_idx on public.shift_swap_requests (requester_id);
create index shift_swaps_target_user_idx on public.shift_swap_requests (target_user_id, status);
create index shift_swaps_coordinator_idx on public.shift_swap_requests (coordinator_id);
```

## 14. Kegiatan & Rapat

```sql
create table public.event_series (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  kind public.event_kind not null,
  category public.event_category not null,
  title text not null,
  description_md text,
  location text,
  start_time time not null,
  duration_minutes integer not null check (duration_minutes between 15 and 1440),
  frequency public.series_frequency not null,
  by_weekday smallint[] ,                    -- 1=Senin..7=Minggu (weekly)
  day_of_month smallint check (day_of_month between 1 and 28),
  week_of_month smallint check (week_of_month between 1 and 5),   -- 5 = terakhir
  starts_on date not null,
  until_date date,
  audience_type public.audience_type not null default 'all',
  audience_rt_ids uuid[] not null default '{}',
  audience_roles public.app_role[] not null default '{}',
  poster_path text,
  capacity integer check (capacity is null or (capacity > 0 and rsvp_enabled)),
  rsvp_enabled boolean not null default false,
  is_active boolean not null default true,
  generated_until date,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index event_series_active_idx on public.event_series (estate_id) where is_active;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  series_id uuid references public.event_series(id),
  club_id uuid,                              -- D67: kegiatan milik klub; FK komposit (estate_id, club_id) ke clubs; tidak bisa diganti
  kind public.event_kind not null,
  category public.event_category not null,
  title text not null check (char_length(title) between 3 and 120),
  description_md text,
  agenda jsonb not null default '[]',        -- rapat: [{"title":"..."}]
  location text,
  online_url text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  audience_type public.audience_type not null default 'all',
  audience_rt_ids uuid[] not null default '{}',
  audience_roles public.app_role[] not null default '{}',
  poster_path text,
  capacity integer check (capacity > 0),
  rsvp_enabled boolean not null default false,
  status public.event_status not null default 'scheduled',
  cancel_reason text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at)
);
create unique index events_series_start_uidx on public.events (series_id, start_at) where series_id is not null;
create index events_estate_kind_start_idx on public.events (estate_id, kind, start_at);
create index events_rt_gin on public.events using gin (audience_rt_ids);
create index events_created_by_idx on public.events (created_by);
alter table public.asset_loans add constraint asset_loans_event_fk foreign key (event_id) references public.events(id);

create table public.event_attendees (
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  invited boolean not null default false,    -- undangan eksplisit (rapat)
  rsvp public.rsvp_status,
  rsvp_at timestamptz,
  attended boolean,
  checked_in_at timestamptz,
  primary key (event_id, user_id)
);
create index event_attendees_user_idx on public.event_attendees (user_id);

-- Klub olahraga (D67). Kegiatan klub = events/event_series dengan club_id (audience_type tetap 'all').
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null check (char_length(btrim(name)) between 3 and 80),
  sport text check (sport is null or char_length(btrim(sport)) between 2 and 40),
  description text check (description is null or char_length(description) <= 500),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, id)
);
create unique index clubs_estate_name_uidx on public.clubs (estate_id, lower(btrim(name))) where is_active;

create table public.club_members (
  club_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id),
  foreign key (estate_id, club_id) references public.clubs(estate_id, id) on delete cascade
);

create table public.meeting_minutes (
  event_id uuid primary key references public.events(id),  -- implementasi: FK komposit (estate_id, event_id)
  estate_id uuid not null references public.estates(id),
  summary_md text not null default '' check (char_length(summary_md) <= 12000),
  decisions jsonb not null default '[]' check (jsonb_typeof(decisions) = 'array'),  -- [{"text":"..."}]
  published_at timestamptz,
  published_by uuid references auth.users(id),
  document_id uuid,                          -- FK setelah documents
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.meeting_action_items (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  event_id uuid not null references public.events(id),
  title text not null check (char_length(btrim(title)) between 3 and 300),
  assignee_id uuid references auth.users(id),
  due_date date,                             -- RPC add_meeting_action_item mewajibkan tenggat
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index action_items_event_idx on public.meeting_action_items (event_id);
create index action_items_assignee_open_idx on public.meeting_action_items (assignee_id) where done_at is null;

-- Lampiran rapat (bucket privat `meeting-attachments`, path {estate_id}/{event_id}/{uuid}.{pdf|jpg|png|webp}, <= 10 MB)
create table public.meeting_attachments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  event_id uuid not null,                    -- FK komposit (estate_id, event_id) -> events
  label text not null check (char_length(btrim(label)) between 1 and 200),
  file_path text not null unique,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
create index meeting_attachments_event_idx on public.meeting_attachments (estate_id, event_id);
```

## 15. Tamu (Visitor Management)

```sql
create table public.visitor_passes (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_id uuid not null references public.units(id),
  host_id uuid not null references auth.users(id),
  visitor_name text not null check (char_length(visitor_name) between 2 and 80),
  visitor_phone text,
  vehicle_plate text,
  visitor_type public.visitor_type not null default 'guest',
  purpose text,
  valid_from timestamptz not null,
  valid_until timestamptz not null,
  is_multi_entry boolean not null default false,
  token_hash text not null unique,           -- sha256(token)
  status public.visitor_pass_status not null default 'active',
  used_count integer not null default 0,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (valid_until > valid_from and valid_until - valid_from <= interval '7 days')
);
create index visitor_passes_unit_idx on public.visitor_passes (unit_id, created_at desc);
create index visitor_passes_host_idx on public.visitor_passes (host_id);
create index visitor_passes_active_idx on public.visitor_passes (estate_id, valid_until) where status = 'active';

create table public.visitor_watchlist (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text,
  vehicle_plate text,
  reason text not null,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  check (name is not null or vehicle_plate is not null)
);
create index visitor_watchlist_estate_idx on public.visitor_watchlist (estate_id) where is_active;

create table public.visitor_logs (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  pass_id uuid references public.visitor_passes(id),
  unit_id uuid not null references public.units(id),
  rt_id uuid not null references public.rts(id),
  host_id uuid references auth.users(id),
  visitor_name text,                          -- boleh null utk kurir cepat
  visitor_phone text,
  vehicle_plate text,
  visitor_type public.visitor_type not null,
  purpose text,
  photo_path text,
  status public.visitor_log_status not null,
  host_decision public.host_decision,
  host_decided_at timestamptz,
  host_decided_by uuid references auth.users(id),
  decision_deadline_at timestamptz,
  check_in_at timestamptz,
  check_in_by uuid references auth.users(id),
  check_out_at timestamptz,
  check_out_by uuid references auth.users(id),
  watchlist_id uuid references public.visitor_watchlist(id),
  notes text,
  anonymized_at timestamptz,
  created_at timestamptz not null default now()
);
create index visitor_logs_estate_time_idx on public.visitor_logs (estate_id, created_at desc, id);
create index visitor_logs_inside_idx on public.visitor_logs (estate_id, check_in_at) where status = 'checked_in';
create index visitor_logs_awaiting_idx on public.visitor_logs (estate_id, decision_deadline_at) where status = 'awaiting_host';
create index visitor_logs_unit_time_idx on public.visitor_logs (unit_id, created_at desc);
create index visitor_logs_pass_idx on public.visitor_logs (pass_id);
create index visitor_logs_rt_idx on public.visitor_logs (rt_id);
create index visitor_logs_host_idx on public.visitor_logs (host_id);
create index visitor_logs_watchlist_idx on public.visitor_logs (watchlist_id) where watchlist_id is not null;
create index visitor_logs_plate_trgm_idx on public.visitor_logs using gin (vehicle_plate extensions.gin_trgm_ops);
```

## 16. Fasilitas, Maintenance, Vendor

> Implementasi T4.01–T4.04 menambah batas panjang teks, `unique (estate_id, id)` pada fasilitas/vendor/jadwal/tiket, `vendor_bank_accounts.account_number` hanya angka 5–30 digit, FK `vendor_contracts.document_id → documents`, trigger `validate_*` (blok, vendor, penanggung jawab, foto sesuai perumahan), dan trigger `validate_cash_tx_links` yang menolak `cash_transactions.vendor_id/maintenance_ticket_id` dari perumahan lain. Foto fasilitas/tiket ada di bucket `media`: `{estate}/facilities/{id}/…` dan `{estate}/tickets/{id}/…`. Tiket dan `ticket_events` hanya ditulis lewat RPC.

```sql
create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  category public.vendor_category not null,
  contact_name text,
  phone text,
  email text,
  address text,
  bank_account_masked text,                  -- 'BCA ••••7890' (diisi trigger dari vendor_bank_accounts)
  status public.vendor_status not null default 'active',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vendors_estate_cat_idx on public.vendors (estate_id, category) where status = 'active';
create index vendors_name_trgm_idx on public.vendors using gin (name extensions.gin_trgm_ops);
alter table public.cash_transactions add constraint cash_tx_vendor_fk foreign key (vendor_id) references public.vendors(id);

create table public.vendor_bank_accounts (   -- RLS: hanya bendahara, ketua_rw, super_admin
  vendor_id uuid primary key references public.vendors(id) on delete cascade,
  estate_id uuid not null references public.estates(id),
  bank_name text not null,
  account_number text not null,
  account_holder text not null,
  updated_at timestamptz not null default now()
);

create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  name text not null,
  type public.facility_type not null,
  block_id uuid references public.blocks(id),
  location_text text,
  condition public.facility_condition not null default 'good',
  photo_paths text[] not null default '{}',
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index facilities_estate_type_idx on public.facilities (estate_id, type) where is_active;
create index facilities_block_idx on public.facilities (block_id);

create table public.maintenance_schedules (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  facility_id uuid not null references public.facilities(id),
  title text not null,
  interval public.maintenance_interval not null,
  next_due_date date not null,
  lead_days smallint not null default 7,
  vendor_id uuid references public.vendors(id),
  assignee_id uuid references auth.users(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index maint_sched_due_idx on public.maintenance_schedules (next_due_date) where is_active;
create index maint_sched_facility_idx on public.maintenance_schedules (facility_id);
create index maint_sched_vendor_idx on public.maintenance_schedules (vendor_id);
create index maint_sched_assignee_idx on public.maintenance_schedules (assignee_id);

create table public.maintenance_tickets (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  facility_id uuid references public.facilities(id),
  schedule_id uuid references public.maintenance_schedules(id),
  title text not null,
  description text,
  priority public.ticket_priority not null default 'medium',
  status public.ticket_status not null default 'open',
  assignee_id uuid references auth.users(id),
  vendor_id uuid references public.vendors(id),
  scheduled_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  cost_estimate bigint check (cost_estimate >= 0),
  actual_cost bigint check (actual_cost >= 0),
  before_photo_paths text[] not null default '{}',
  after_photo_paths text[] not null default '{}',
  completion_note text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tickets_estate_status_idx on public.maintenance_tickets (estate_id, status, priority);
create index tickets_facility_idx on public.maintenance_tickets (facility_id);
create index tickets_schedule_idx on public.maintenance_tickets (schedule_id);
create index tickets_assignee_idx on public.maintenance_tickets (assignee_id) where status not in ('done','cancelled');
create index tickets_vendor_idx on public.maintenance_tickets (vendor_id);
create index tickets_created_by_idx on public.maintenance_tickets (created_by);
create unique index tickets_schedule_open_uidx on public.maintenance_tickets (schedule_id)
  where schedule_id is not null and status not in ('done','cancelled');
alter table public.reports add constraint reports_ticket_fk foreign key (maintenance_ticket_id) references public.maintenance_tickets(id);
alter table public.cash_transactions add constraint cash_tx_ticket_fk foreign key (maintenance_ticket_id) references public.maintenance_tickets(id);

create table public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  ticket_id uuid not null references public.maintenance_tickets(id),
  actor_id uuid references auth.users(id),
  from_status public.ticket_status,
  to_status public.ticket_status not null,
  note text,
  created_at timestamptz not null default now()
);
create index ticket_events_ticket_idx on public.ticket_events (ticket_id, created_at);
create index ticket_events_actor_idx on public.ticket_events (actor_id);

create table public.vendor_contracts (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  vendor_id uuid not null references public.vendors(id),
  title text not null,
  value bigint check (value >= 0),
  start_date date not null,
  end_date date,
  document_id uuid,                          -- FK setelah documents
  status public.contract_status not null default 'active',
  reminder_days smallint not null default 30,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index vendor_contracts_vendor_idx on public.vendor_contracts (vendor_id);
create index vendor_contracts_end_idx on public.vendor_contracts (end_date) where status = 'active';

create table public.vendor_ratings (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  vendor_id uuid not null references public.vendors(id),
  ticket_id uuid references public.maintenance_tickets(id),
  rating smallint not null check (rating between 1 and 5),
  comment text,
  rated_by uuid not null references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (ticket_id, rated_by)
);
create index vendor_ratings_vendor_idx on public.vendor_ratings (vendor_id);
create index vendor_ratings_ticket_idx on public.vendor_ratings (ticket_id);
```

## 17. Voting & Musyawarah

```sql
create table public.polls (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  title text not null check (char_length(title) between 5 and 160),
  description_md text,
  type public.poll_type not null,
  max_choices smallint not null default 1 check (max_choices >= 1),
  audience_rt_ids uuid[] not null default '{}',   -- kosong = semua RT
  quorum_percent smallint not null default 50 check (quorum_percent between 0 and 100),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  results_visibility public.results_visibility not null default 'after_close',
  event_id uuid references public.events(id),
  status public.poll_status not null default 'draft',
  auto_open boolean not null default true,    -- cron membuka otomatis saat opens_at
  eligible_unit_count integer,               -- snapshot saat dibuka
  voting_right_at_open public.voting_right,  -- mode hak suara saat voting dibuka
  close_reason text,
  cancel_reason text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at > opens_at),
  check (type = 'multiple_choice' or max_choices = 1)
);
create index polls_estate_status_idx on public.polls (estate_id, status, closes_at);
create index polls_event_idx on public.polls (event_id);
create index polls_created_by_idx on public.polls (created_by);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 200),
  sort_order smallint not null default 0
);
create index poll_options_poll_idx on public.poll_options (poll_id, sort_order);

create table public.poll_eligible_units (     -- snapshot saat poll dibuka
  poll_id uuid not null references public.polls(id) on delete cascade,
  unit_id uuid not null references public.units(id),
  estate_id uuid not null references public.estates(id),
  primary key (poll_id, unit_id)
);
create index poll_eligible_units_unit_idx on public.poll_eligible_units (unit_id);

create table public.poll_voters (             -- SIAPA sudah memilih (tanpa pilihan)
  poll_id uuid not null references public.polls(id),
  unit_id uuid not null references public.units(id),
  estate_id uuid not null references public.estates(id),
  voted_by uuid not null references auth.users(id),
  voted_on date not null default current_date,   -- sengaja hanya tanggal
  primary key (poll_id, unit_id)
);
create index poll_voters_unit_idx on public.poll_voters (unit_id);
create index poll_voters_voted_by_idx on public.poll_voters (voted_by);

create table public.poll_ballots (            -- APA yang dipilih (tanpa identitas, tanpa waktu)
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id),
  option_id uuid not null references public.poll_options(id)
);
create index poll_ballots_poll_option_idx on public.poll_ballots (poll_id, option_id);
create index poll_ballots_option_idx on public.poll_ballots (option_id);

create table public.poll_comments (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  poll_id uuid not null references public.polls(id),
  parent_id uuid references public.poll_comments(id),
  author_id uuid not null references auth.users(id),
  body text not null check (char_length(body) between 1 and 1000),
  is_hidden boolean not null default false,
  hidden_by uuid references auth.users(id),
  hidden_reason text,
  flag_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index poll_comments_poll_idx on public.poll_comments (poll_id, created_at);
create index poll_comments_parent_idx on public.poll_comments (parent_id);
create index poll_comments_author_idx on public.poll_comments (author_id);

create table public.poll_comment_flags (
  comment_id uuid not null references public.poll_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  estate_id uuid not null references public.estates(id),
  created_at timestamptz not null default now(),
  primary key (comment_id, user_id)
);
create index poll_comment_flags_user_idx on public.poll_comment_flags (user_id);
```

> `poll_ballots` **sengaja tanpa** `estate_id`, `created_at`, maupun kolom penghubung ke rumah/pengguna. RLS: tidak ada SELECT untuk siapa pun; hasil hanya via RPC `get_poll_results`. Lihat `05-security.md` §7.

## 18. Dokumen

```sql
create table public.document_folders (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  parent_id uuid references public.document_folders(id),
  name text not null,
  system_code text,                          -- 'finance_reports','minutes','contracts','bylaws','decrees','letters','forms','other'
  default_access public.doc_access_level not null default 'board',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (estate_id, parent_id, name)
);
create unique index document_folders_code_uidx on public.document_folders (estate_id, system_code) where system_code is not null;
create index document_folders_parent_idx on public.document_folders (parent_id);
create unique index document_folders_root_name_uidx on public.document_folders (estate_id, lower(name)) where parent_id is null;  -- nama folder akar unik (NULL parent tidak tercakup unique di atas)
-- Folder bawaan (BR18.1): Laporan Keuangan, Notulen Rapat, AD/ART & Peraturan, SK Pengurus, Surat Masuk/Keluar, Formulir, Kontrak Vendor, Lainnya (`private.ensure_default_document_folders`).

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  folder_id uuid not null references public.document_folders(id),
  title text not null check (char_length(title) between 2 and 200),
  description text,
  tags text[] not null default '{}',                      -- maks 10, huruf kecil, unik (check + normalisasi di RPC)
  access_level public.doc_access_level not null,
  access_roles public.app_role[] not null default '{}',  -- utk 'restricted'
  current_version integer not null default 1,
  file_path text not null,                    -- versi terbaru
  file_name text,                             -- nama berkas asli (untuk unduhan)
  mime_type text not null,
  size_bytes bigint not null check (size_bytes <= 20971520),
  doc_date date,                              -- tanggal dokumen (mis. tgl SK)
  uploaded_by uuid references auth.users(id) default auth.uid(),
  archived_at timestamptz,
  search tsvector,                            -- diisi trigger private.documents_fill_search: to_tsvector('simple', unaccent(judul + keterangan + tag))
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (access_level <> 'restricted' or cardinality(access_roles) > 0)
);
create index documents_folder_idx on public.documents (folder_id, created_at desc) where archived_at is null;
create index documents_estate_access_idx on public.documents (estate_id, access_level);
create index documents_search_idx on public.documents using gin (search);
create index documents_uploaded_by_idx on public.documents (uploaded_by);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  document_id uuid not null references public.documents(id),
  version integer not null,
  file_path text not null,
  file_name text,
  mime_type text not null,
  size_bytes bigint not null,
  note text,                                  -- catatan perubahan (maks 500)
  uploaded_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

alter table public.finance_periods add constraint finance_periods_doc_fk foreign key (report_document_id) references public.documents(id);
alter table public.meeting_minutes add constraint meeting_minutes_doc_fk foreign key (document_id) references public.documents(id);
alter table public.vendor_contracts add constraint vendor_contracts_doc_fk foreign key (document_id) references public.documents(id);
create index finance_periods_doc_idx on public.finance_periods (report_document_id);
create index meeting_minutes_doc_idx on public.meeting_minutes (document_id);
create index vendor_contracts_doc_idx on public.vendor_contracts (document_id);
```

## 19. View (semua `security_invoker = true`)

```sql
-- Status IPL per rumah per periode (dasar dasbor kepatuhan)
create view public.v_unit_ipl_status with (security_invoker = true) as
select b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period,
       sum(b.amount) as amount,
       case when bool_and(b.status in ('paid','waived')) then 'paid'
            when bool_or(b.status = 'pending_verification') then 'pending'
            else 'unpaid' end as status
from public.bills b
join public.units u on u.id = b.unit_id and u.is_billable
where b.bill_type = 'ipl' and b.status <> 'cancelled'
group by b.estate_id, b.unit_id, b.rt_id, b.block_id, b.period;

-- Saldo kas (hanya transaksi posted)
create view public.v_cash_balances with (security_invoker = true) as
select a.id as cash_account_id, a.estate_id, a.name, a.type,
       a.opening_balance
       + coalesce(sum(case when t.direction = 'in' then t.amount end) filter (where t.status = 'posted'), 0)
       - coalesce(sum(case when t.direction = 'out' then t.amount end) filter (where t.status = 'posted'), 0) as balance
from public.cash_accounts a
left join public.cash_transactions t on t.cash_account_id = a.id and t.trx_date >= a.opening_date
group by a.id;

-- Petugas yang sedang bertugas (untuk pengurus/security; warga memakai RPC get_on_duty_security)
create view public.v_security_on_duty with (security_invoker = true) as
select s.estate_id, s.id as shift_id, s.user_id, p.full_name, s.post_id, sp.name as post_name, s.start_at, s.end_at, s.status
from public.security_shifts s
join public.profiles p on p.id = s.user_id
left join public.security_posts sp on sp.id = s.post_id
where s.status in ('scheduled','on_duty') and now() <@ tstzrange(s.start_at, s.end_at, '[)');

```

> **View `security_invoker` tidak bisa menampilkan lebih dari yang diizinkan RLS tabel dasarnya.** Data yang warga butuhkan tetapi tabel dasarnya tertutup untuk warga disediakan lewat **RPC `security definer`** yang mengembalikan kolom aman saja: `list_cameras()` (kamera publik tanpa serial), `get_display_names(p_user_ids uuid[])` (nama tampilan pengguna se-estate), `get_on_duty_security()` (nama + pos petugas yang sedang bertugas). Lihat `07-api-backend.md` §2.9.
>
> Agregat yang butuh lintas-RLS (statistik kependudukan untuk warga, hasil voting, ringkasan kas warga, kepatuhan) disediakan lewat **RPC `security definer`** yang mengembalikan angka agregat saja — lihat `07-api-backend.md`.

## 20. Trigger

| Trigger | Tabel | Fungsi | Perilaku |
|---|---|---|---|
| `set_updated_at` | semua tabel ber-`updated_at` | `private.set_updated_at()` | `new.updated_at = now()` |
| `units_fill` | units (before insert/update of block_id, number) | `private.units_fill()` | isi `rt_id` dari blocks, `label = blocks.code || '-' || number` |
| `households_fill` | households | `private.fill_rt_from_unit()` | isi `rt_id` dari units |
| `residents_fill` | residents | `private.residents_fill()` | isi `unit_id`, `rt_id` dari households |
| `bills_fill` | bills | `private.fill_location_from_unit()` | isi `rt_id`, `block_id` |
| `payments_fill`, `panic_fill`, `visitor_logs_fill`, `reports_fill` | | `private.fill_location_from_unit()` | isi `rt_id` (dan `block_id` bila ada kolomnya) |
| `identity_active_sync` | residents (after update of is_active), households (after update of status) | `private.sync_identity_active()` | sinkron `is_active` di `private.resident_identities` / `household_identities` |
| `prevent_delete` | bills, bill_items, unit_component_exemptions, payments, payment_allocations, receipts, cash_transactions, finance_periods, unit_credits, audit_logs, sensitive_access_logs, panic_events, panic_event_logs, poll_voters, poll_ballots | `private.prevent_delete()` | `raise exception 'delete_not_allowed'` |
| `receipts_immutable` | receipts (before update) | `private.receipts_immutable()` | hanya `voided_at`, `void_reason` yang boleh berubah |
| `closed_period_guard` | cash_transactions (before insert/update) | `private.closed_period_guard()` | tolak jika `date_trunc('month', trx_date)` ada di `finance_periods` |
| `audit` | households, residents, user_roles, bills, payments, receipts, cash_transactions, cash_accounts, billing_rates, billing_components, bill_items, unit_component_exemptions, estate_settings, polls | `private.audit_row()` | tulis `audit_logs` |
| `pin_limit` | announcements (after update of is_pinned) | `private.announcement_pin_limit()` | lepas sematan tertua bila > 3 |
| `role_change_bump` | user_roles (after insert/update) | `private.bump_claims_version()` | `profiles.claims_version += 1` + notifikasi "Peran Anda berubah, muat ulang" |
| `panic_dispatch` | panic_events (after insert) | `private.enqueue_panic_dispatch()` | `net.http_post` ke Edge Function `panic-dispatch` (stage initial) |
| `enqueue_proof_check` | payments (after insert, method `transfer`, status `pending`) | `private.enqueue_proof_check()` | bila `ai_check_settings.enabled` dan kunci Vault ada: baris `payment_proof_checks` `queued` (PDF: `skipped`); galat hanya dicatat, tidak menggagalkan pembayaran |
| `notify_push` | notifications (after insert, when `push_requested`) | `private.enqueue_push()` | `net.http_post` ke `send-push` (batched per 100 via cron sebagai cadangan) |

## 21. Data Seed Wajib (production)

1. `estates` KIR 2 + `estate_settings`. Perumahan baru: RPC `platform_create_estate` atau `scripts/seed-estate.sql`; keduanya memanggil `private.seed_estate_defaults(estate_id)` (settings, 18 kategori kas sistem, 8 folder dokumen; trigger `estates` menambah Pos Utama dan shift Pagi/Siang/Malam) sehingga hasilnya identik. Tarif IPL, rekening kas, dan struktur RT/blok/rumah diisi pengurus perumahan itu sendiri.
2. `rts`, `blocks`, `units` (impor dari CSV pengurus: `rt,block,number,occupancy_status`) melalui menu Struktur & Rumah oleh super_admin dengan MFA.
3. `cash_categories` default (lihat PRD BR02.2) dengan `code` sistem: in: `ipl`, `levy`, `asset_rental`, `unit_deposit_in` (titipan/kelebihan bayar warga), `transfer_in`, `donation`, `other_in`; out: `unit_deposit_out` (pemakaian titipan, reklasifikasi), `transfer_out`, `security_salary`, `cleaning`, `utilities`, `maintenance`, `events`, `admin`, `social`, `other_out`. Kategori ber-`code` sistem tidak bisa dihapus/diubah warga.
4. `shift_templates` Pagi/Siang/Malam; `security_posts` Pos Utama.
5. `document_folders` default dengan `system_code`.
6. `billing_rates` awal (nominal dari bendahara).
7. Akun super_admin pertama dibuat lewat script `scripts/bootstrap-admin.ts` (perumahan pertama) atau, untuk perumahan lain, lewat Edge Function `platform-invite-admin`. Admin platform pertama: `scripts/bootstrap-platform-admin.ts`.

## 22. Retensi Data

| Data | Retensi | Mekanisme |
|---|---|---|
| Data pribadi tamu dalam riwayat dan kartu kunjungan | 12 bulan | Cron bulanan menghapus identitas di log dan kartu yang kedaluwarsa, serta menandai `visitor_logs.anonymized_at`. Foto dalam antrean kehilangan akses dan dihapus dari Storage lewat Edge Function. |
| Foto absensi security | 6 bulan setelah `security_shifts.end_at` | Cron harian `attendance_photo_retirement` (`private.retire_attendance_photos`): mengosongkan `check_in_photo_path`/`check_out_photo_path`, memasukkan path ke antrean `private.retired_attendance_photos` (foto antrean langsung tidak terbaca lewat policy `security_attendance_select`). Cron `attendance_photo_retention` memanggil Edge Function `attendance-retention` yang menghapus objek lewat Storage API lalu mengonfirmasi antrean. Baris absensi (status, jam, lokasi check-in) tetap |
| Log ekspor data (`data_export_logs`) | 5 tahun | mengikuti audit log; append-only (belum ada job purge, sama seperti `audit_logs`) |
| Perangkat login (`private.login_devices`) | selama akun aktif | label peramban+OS dan sidik SHA-256 saja; dihapus oleh trigger saat `profiles.anonymized_at` terisi |
| Warga pindah (`residents` di KK `moved_out`) | 12 bulan setelah `left_at` (atau `move_out_date` KK bila `left_at` kosong) | `private.anonymize_moved_out_residents` (job `data_retention`): null-kan NIK, HP, agama, pekerjaan, nama panggilan, tanggal lahir → tahun saja; hapus identitas terenkripsi; nama dipertahankan untuk riwayat keuangan |
| Notifikasi | 6 bulan | job `cleanup_notifications` mingguan (`private.cleanup_notifications`) |
| Bukti transfer | 5 tahun | (kebutuhan audit keuangan) |
| Audit & sensitive access log | 5 tahun | |
| Panic events | 3 tahun | job `data_retention`: koordinat (`lat/lng/accuracy_m`) dikosongkan setelah 3 tahun; barisnya tetap sebagai riwayat |
