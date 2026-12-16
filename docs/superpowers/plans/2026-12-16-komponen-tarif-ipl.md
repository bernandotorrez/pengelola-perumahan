# Komponen Tarif IPL Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** IPL tersusun dari komponen bernama yang diatur Bendahara, rumah bisa dikecualikan dari komponen tertentu, dan ada laporan per komponen.

**Architecture:** Satu tagihan IPL per rumah per bulan tetap; `bills.amount` = jumlah komponen yang berlaku, rincian disimpan di `bill_items`. Tarif per komponen di `billing_rates` (+`component_id`), pengecualian di `unit_component_exemptions`. Semua tulis lewat RPC `security definer` (aal2, bendahara/super_admin). Pembayaran, alokasi, dan kas tidak berubah.

**Tech Stack:** Postgres/Supabase (migration, pgTAP), React 19 + Vite + TS, TanStack Router/Query, HeroUI/Tailwind, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-komponen-tarif-ipl-design.md`

## Global Constraints

- Migration lama tidak pernah diubah; semua perubahan skema lewat migration baru (AGENTS.md). Jangan jalankan migration ke staging/produksi; hanya DB lokal.
- Uang `bigint` rupiah; waktu `timestamptz`, tanggal periode = hari ke-1 bulan (zona `Asia/Jakarta` untuk "bulan berjalan").
- Setiap tabel baru: `estate_id`, RLS aktif, `revoke all ... from anon, authenticated` lalu `grant select` saja, audit trigger `private.audit_row()`, indeks FK.
- RPC: `language plpgsql`, `security definer`, `set search_path = ''`, `revoke execute ... from public, anon`, `grant execute ... to authenticated`. Urutan cek: `private.estate_id()` null → `common.forbidden` (42501); `not private.aal2()` → `auth.mfa_required` (42501); peran salah → `finance.insufficient_permission` (42501); input salah → `common.invalid_input` (P0001); tidak ditemukan → `common.not_found` (P0001). Peran memakai `private.has_role_fresh(...)`.
- Data keuangan tidak di-DELETE (pengecualian dicabut lewat `revoked_at`).
- UI bahasa Indonesia, teks baru lewat kunci `src/locales/id.json`; ikon dari `@/components/icons`, tanpa emoji; kode dan commit bahasa Inggris; judul PR/commit diawali `[komponen-ipl]`.
- Maksimal 12 komponen per perumahan; nama komponen unik per perumahan (tanpa membedakan huruf besar/kecil).
- Setelah migration berubah: `pnpm gen:types` (`src/lib/database.types.ts` ikut di-commit).
- Jangan commit kecuali pengguna meminta; langkah "Commit" di bawah hanya dijalankan bila diminta.
- Setup DB lokal: `pnpm exec supabase start -x studio,imgproxy,vector,logflare,edge-runtime` (RAM Docker kecil; jangan hentikan stack milik pengguna), `pnpm exec supabase db reset`, `pnpm exec supabase test db`. Hentikan hanya yang Anda mulai.

## Review Focus

1. Rumah dengan semua komponen dikecualikan: tidak boleh ada tagihan Rp 0 dan tidak boleh error (test T3).
2. Pengecualian berbatas `valid_until` yang lewat, dicabut, atau tumpang tindih: hasil tagihan benar dan tumpang tindih ditolak (T2, T3).
3. Tagihan IPL lama tanpa `bill_items`: tetap tampil, total laporan tetap cocok lewat baris "Tanpa rincian" (T5, T8).
4. Pengguna perumahan lain tidak bisa membaca atau menulis komponen, tarif, pengecualian, item, atau laporan perumahan ini (T1, T2, T5).
5. Estate baru (`platform_create_estate`) dan skrip seed yang menyisipkan `billing_rates` tanpa `component_id` tetap berfungsi (T1).

---

## File Structure

| File | Tanggung jawab |
|---|---|
| `supabase/migrations/20261220010100_billing_components_schema.sql` | tabel, backfill, trigger, RLS, audit (T1) |
| `supabase/migrations/20261220010200_billing_component_rpcs.sql` | RPC kelola komponen, tarif, pengecualian (T2) |
| `supabase/migrations/20261220010300_billing_component_engine.sql` | `private.unit_bill_components`, `generate_monthly_bills`, `create_advance_bills` (T3) |
| `supabase/migrations/20261220010400_billing_component_report_receipt.sql` | `get_component_report`, `issue_receipt_for_payment` dengan komponen (T4) |
| `supabase/tests/093_…096_*.test.sql` | pgTAP per migration; `018_billing_engine.test.sql` disesuaikan |
| `src/features/billing/api.ts` | tipe + fungsi API baru (T5) |
| `src/features/billing/BillingRatesPage.tsx` (+test) | formulir Rincian IPL (T6) |
| `src/features/billing/ComponentExemptionsPage.tsx` (+test) | halaman Pengecualian Rumah (T7) |
| `src/features/billing/ComponentReportPage.tsx` (+test) | laporan per komponen (T8) |
| `src/features/billing/BillBreakdown.tsx` (+test) | rincian komponen pada tagihan dan kuitansi (T9) |
| `src/routes/_admin/admin/tagihan/pengecualian.tsx`, `komponen.tsx` | rute baru |
| `src/components/layout/navigation.ts`, `src/locales/id.json`, `e2e/menu-access.spec.ts` | menu, akses, teks |
| `supabase/seed.sql`, `scripts/seed-demo-kir2.sql`, `scripts/load-test.sql` | `on conflict` pada `billing_rates` disesuaikan (T1) |
| `docs/*` | D45, BR12, skema, keamanan, API, changelog (T10) |

---

### Task 1: Skema, backfill, trigger, RLS

**Files:**
- Create: `supabase/migrations/20261220010100_billing_components_schema.sql`
- Create: `supabase/tests/093_billing_components_schema.test.sql`
- Modify: `supabase/seed.sql:237-239`, `scripts/seed-demo-kir2.sql` (insert `billing_rates` ~baris 168), `scripts/load-test.sql` (baris 91 dan 222): ganti `on conflict (estate_id, bill_type, effective_from)` menjadi `on conflict do nothing` (constraint lama dihapus).

**Interfaces:**
- Produces tabel: `public.billing_components(id, estate_id, code text, name text, sort_order smallint default 0, is_active boolean default true, created_at)`; unique `(estate_id, code)` dan unique index `(estate_id, lower(name))`.
- `public.billing_rates` + kolom `component_id uuid not null references billing_components(id)`; constraint unique lama `(estate_id, bill_type, effective_from)` dihapus (nama bawaan `billing_rates_estate_id_bill_type_effective_from_key`), diganti unique `(estate_id, component_id, effective_from)`; indeks pada `component_id`.
- `public.bill_items(id, estate_id, bill_id → bills, component_id → billing_components, name text not null, amount bigint check (amount > 0), created_at)`; unique `(bill_id, component_id)`; indeks `(bill_id)`, `(component_id)`.
- `public.unit_component_exemptions(id, estate_id, unit_id → units, component_id → billing_components, valid_from date check (day = 1), valid_until date check (null or day = 1), reason text not null, created_by default auth.uid(), created_at, revoked_at, revoked_by)`; check `valid_until is null or valid_until >= valid_from`; indeks `(unit_id, component_id)`, `(estate_id)`.
- Komponen bawaan: `code = 'ipl'`, `name = 'IPL (belum dirinci)'`, `sort_order = 0`.
- Trigger `private.ensure_default_billing_component()` (after insert on `estates`): menyisipkan komponen bawaan. Trigger `private.fill_billing_rate_component()` (before insert on `billing_rates`): bila `component_id is null`, isi dengan komponen `code = 'ipl'` perumahan itu (buat bila belum ada).

- [ ] **Step 1: Tulis tes `093_billing_components_schema.test.sql` (gagal dulu)**, pola `begin; set search_path = public, extensions; select plan(N); … select * from finish(); rollback;`. Pengguna seed: bendahara `11111111-1111-1111-1111-111111111106`, warga C-12 `…111`, super `…101`. Estate seed `00000000-0000-0000-0000-000000000001`. Asersi:
  - setiap perumahan yang ada punya tepat satu komponen `code='ipl'` bernama `IPL (belum dirinci)`; setiap `billing_rates` seed punya `component_id` yang menunjuk komponen itu.
  - menyisipkan perumahan baru (`insert into public.estates …`) otomatis membuat komponen `ipl`.
  - menyisipkan `billing_rates` tanpa `component_id` terisi komponen `ipl` (pakai `on conflict do nothing` pada insert kedua dengan tanggal sama, tidak error).
  - RLS: warga seed membaca `billing_components` dan `billing_rates` perumahannya (count ≥ 1) tetapi `unit_component_exemptions` count = 0; bendahara membaca ketiganya; pengguna estate lain (buat estate kedua `93000000-0000-4000-8000-000000000001` + `tests.create_user`) melihat 0 baris di keempat tabel.
  - `insert`/`update`/`delete` langsung pada ketiga tabel baru oleh `authenticated` ditolak (`throws_ok … '42501'`).
  - `bill_items` terlihat oleh warga hanya untuk tagihan yang terlihat (sisipkan item untuk tagihan warga dan tagihan rumah lain lewat peran postgres, lalu cek count sebagai warga = hanya miliknya).
  - audit: sisipan ke `billing_components` menulis baris `audit_logs`.

- [ ] **Step 2: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` → tes 093 GAGAL (tabel belum ada).

- [ ] **Step 3: Tulis migration skema.** Isi: buat tiga tabel (+ `enable row level security`, `revoke all … from anon, authenticated`, `grant select … to authenticated`); backfill komponen `ipl` untuk semua `estates`, isi `billing_rates.component_id` lalu `set not null`; ganti unique; dua fungsi trigger `security definer set search_path = ''` + trigger; policy select:
  - `billing_components`, `billing_rates`: `estate_id = (select private.estate_id())`.
  - `unit_component_exemptions`: sama ditambah `(select private.has_any_role(array['bendahara','ketua_rw','super_admin']))` (pola `unit_credits_select`).
  - `bill_items`: `estate_id = (select private.estate_id()) and exists (select 1 from public.bills b where b.id = bill_id)` (pola `payment_allocations_select`; RLS `bills` yang menyaring).
  - audit trigger `after insert or update … execute function private.audit_row()` pada `billing_components`, `billing_rates` (sudah ada), `unit_component_exemptions`, `bill_items`.
  Edit tiga skrip seed seperti di daftar Files.

- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` → seluruh suite hijau (termasuk 018 yang belum diubah; 018 baru gagal di T2 karena RPC lama dihapus).

- [ ] **Step 5: Commit** (hanya bila diminta): `git add supabase/migrations/20261220010100_billing_components_schema.sql supabase/tests/093_billing_components_schema.test.sql supabase/seed.sql scripts/seed-demo-kir2.sql scripts/load-test.sql && git commit -m "[komponen-ipl] add billing components, bill items and exemptions schema"`

---

### Task 2: RPC komponen, tarif, pengecualian

**Files:**
- Create: `supabase/migrations/20261220010200_billing_component_rpcs.sql`
- Create: `supabase/tests/094_billing_component_rpcs.test.sql`
- Modify: `supabase/tests/018_billing_engine.test.sql:25` (ganti pemanggilan `set_billing_rate` dengan `set_billing_rates`)

**Interfaces:**
- Consumes: tabel T1.
- Produces:
  - `public.upsert_billing_component(p_id uuid, p_name text, p_is_active boolean default true, p_sort_order smallint default null) returns uuid`: `p_id` null = buat (kode `'k' || substr(replace(gen_random_uuid()::text,'-',''),1,8)`, `sort_order` default = max+1); nama di-`trim`, 2–60 karakter; menolak komponen ke-13 dan nama kembar (`common.invalid_input`); `p_id` milik perumahan lain → `common.not_found`.
  - `public.set_billing_rates(p_effective_from date, p_items jsonb, p_note text default null) returns integer`: `p_items` = `[{"component_id": uuid, "amount": number}]`, minimal 1, tanpa komponen ganda, semua komponen milik perumahan pemanggil dan aktif, `amount` bilangan bulat > 0; `p_effective_from` tanggal 1 dan ≥ bulan berjalan Jakarta; upsert `(estate_id, component_id, effective_from)` (set `amount`, `note`, `created_by`); mengembalikan jumlah baris. `drop function public.set_billing_rate(bigint, date, text)`.
  - `public.add_unit_component_exemption(p_unit_id uuid, p_component_ids uuid[], p_valid_from date, p_valid_until date, p_reason text) returns uuid[]`: `valid_from` tanggal 1 dan ≥ bulan berjalan; `valid_until` null atau tanggal 1 dan ≥ `valid_from`; alasan `trim` ≥ 5 karakter; array tak kosong tanpa duplikat; rumah dan semua komponen milik perumahan pemanggil; tolak bila ada pengecualian aktif (tidak dicabut) untuk pasangan yang sama dengan rentang tumpang tindih (`common.invalid_input`); satu baris per komponen, atomik.
  - `public.revoke_unit_component_exemption(p_id uuid) returns void`: isi `revoked_at = now()`, `revoked_by = auth.uid()`; sudah dicabut atau bukan milik perumahan → `common.not_found`.
  - Semua: bendahara atau super_admin, aal2.

- [ ] **Step 1: Tulis tes `094_billing_component_rpcs.test.sql`.** Asersi (nama = judul pesan tes):
  - bendahara aal2: `upsert_billing_component(null,'Iuran Security')` mengembalikan uuid; nama sama berbeda huruf besar ditolak; komponen ke-13 ditolak; `set_billing_rates(bulan_depan, '[{...security 95000},{...kas 20000}]')` mengembalikan `2`; hasil baris `billing_rates` benar; ulangi dengan nominal lain mengubah baris (bukan menambah).
  - `set_billing_rates` ditolak: tanggal bukan tanggal 1, bulan lalu, `amount` 0, komponen nonaktif, komponen estate lain, item kosong, komponen ganda.
  - bendahara aal1 → `auth.mfa_required`; warga → `finance.insufficient_permission`; ketua_rw → `finance.insufficient_permission`.
  - pengecualian: `add_unit_component_exemption(unit C-12, array[sampah], bulan_ini, null, 'Rumah belum dihuni')` mengembalikan array 1 elemen; tumpang tindih ditolak; alasan 3 karakter ditolak; `valid_from` bulan lalu ditolak; `valid_until < valid_from` ditolak; dua komponen sekaligus membuat 2 baris; unit estate lain → `common.not_found`; cabut lalu tambah ulang berhasil; cabut dua kali → `common.not_found`.
  - sisi `018`: edit baris 25 menjadi `public.set_billing_rates((current_setting('test.period')::date + interval '1 month')::date, jsonb_build_array(jsonb_build_object('component_id', (select id from public.billing_components where estate_id = '00000000-0000-0000-0000-000000000001' and code = 'ipl'), 'amount', 175000)), 'Tarif baru') = 1` (ubah `ok(... is not null …)` menjadi `is(..., 1, ...)`).

- [ ] **Step 2: Jalankan** `pnpm exec supabase test db` → 094 dan 018 GAGAL.

- [ ] **Step 3: Implementasikan RPC di migration** sesuai signature di atas. Bantu dengan satu fungsi privat `private.require_billing_admin()` (cek estate, aal2, peran; mengembalikan `estate_id`) agar empat RPC tidak menyalin cek yang sama.

- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` → hijau.

- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261220010200_billing_component_rpcs.sql supabase/tests/094_billing_component_rpcs.test.sql supabase/tests/018_billing_engine.test.sql && git commit -m "[komponen-ipl] add component, rate and exemption RPCs"`

---

### Task 3: Mesin tagihan memakai komponen

**Files:**
- Create: `supabase/migrations/20261220010300_billing_component_engine.sql`
- Create: `supabase/tests/095_billing_component_engine.test.sql`

**Interfaces:**
- Consumes: tabel T1, RPC T2.
- Produces:
  - `private.unit_bill_components(p_estate_id uuid, p_unit_id uuid, p_period date, p_rate_month date default null) returns table(component_id uuid, name text, amount bigint)`: `stable`, `security definer`, `set search_path = ''`. Komponen `is_active` yang punya tarif `effective_from <= coalesce(p_rate_month, p_period)` (tarif terbaru per komponen), dikurangi komponen dengan pengecualian aktif (`revoked_at is null`, `valid_from <= p_period`, `valid_until is null or p_period <= valid_until`). Urut `sort_order, created_at`. `revoke execute … from public, anon, authenticated`.
  - `public.generate_monthly_bills(p_estate_id uuid, p_period date) returns integer`: signature dan kontrak lama tetap (cek peran/aal2, idempoten, `apply_unit_credits`, notifikasi); tarif dan komponen dari `private.unit_bill_components(estate, unit, p_period)`; satu `bills` + `bill_items` per rumah `is_billable` yang belum punya tagihan; `bills.amount` = jumlah item; rumah tanpa komponen tersisa dilewati; bila perumahan tidak punya tarif sama sekali kembalikan 0 (seperti sekarang).
  - `public.create_advance_bills(p_unit_id uuid, p_months integer) returns setof public.bills`: signature lama; tarif diambil pada **bulan berjalan** (`p_rate_month = v_cur_month`), pengecualian pada periode tiap tagihan; bila perumahan tidak punya komponen bertarif pada bulan berjalan lempar `common.not_found` (perilaku lama); bulan yang semua komponennya dikecualikan dilewati tanpa tagihan.
  - Salin badan kedua fungsi dari `supabase/migrations/20261210002300_billing_engine.sql` dan ubah hanya bagian pengambilan tarif dan sisipan; jangan ubah bagian lain.

- [ ] **Step 1: Tulis tes `095_billing_component_engine.test.sql`.** Persiapan: bendahara aal2 membuat komponen Kas, Security, Sampah, `set_billing_rates` untuk bulan berjalan (Kas 20000, Security 95000, Sampah 35000); komponen `ipl` bawaan dinonaktifkan lewat `upsert_billing_component(id, 'IPL (belum dirinci)', false)`. Asersi:
  - `generate_monthly_bills` periode berjalan mengembalikan 60; setiap tagihan `amount = 150000` dan punya 3 `bill_items` yang jumlahnya = `amount`.
  - pengecualian Sampah untuk C-12 sebelum penerbitan → tagihan C-12 `115000` dengan 2 item; unit lain tetap `150000`.
  - panggilan kedua mengembalikan 0 (idempoten).
  - pengecualian `valid_until` bulan lalu tidak berlaku (tagihan penuh); pengecualian dicabut tidak berlaku.
  - semua tiga komponen dikecualikan untuk satu rumah → tidak ada tagihan untuk rumah itu dan fungsi tidak error.
  - `is_billable = false` tetap dilewati.
  - tarif bulan depan berbeda (Security 100000 mulai bulan depan): tagihan bulan berjalan yang sudah terbit tidak berubah; periode bulan depan memakai 100000.
  - `create_advance_bills(unit, 2)`: jumlah tiap tagihan memakai tarif bulan berjalan; pengecualian berbatas `valid_until` = bulan berjalan membuat bulan kedua penuh dan bulan pertama dikurangi.
  - tagihan lama (sisipkan `bills` IPL manual tanpa item) tidak disentuh.
  - deposit `unit_credits` tetap otomatis melunasi tagihan (`apply_unit_credits` tidak berubah).

- [ ] **Step 2: Jalankan** `pnpm exec supabase test db` → 095 GAGAL; 018 masih hijau (komponen bawaan dengan satu tarif memberi hasil yang sama dengan kode lama).

- [ ] **Step 3: Implementasikan migration** (`create or replace` untuk dua fungsi publik + fungsi privat baru).

- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` → hijau.

- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261220010300_billing_component_engine.sql supabase/tests/095_billing_component_engine.test.sql && git commit -m "[komponen-ipl] issue bills from components with per-unit exemptions"`

---

### Task 4: Laporan komponen dan komponen di snapshot kuitansi

**Files:**
- Create: `supabase/migrations/20261220010400_billing_component_report_receipt.sql`
- Create: `supabase/tests/096_billing_component_report_receipt.test.sql`

**Interfaces:**
- Consumes: T1, T3 (tagihan berisi item).
- Produces:
  - `public.get_component_report(p_from date, p_to date) returns jsonb`: `stable`, `security definer`, `set search_path = ''`; cek estate, aal2, peran `bendahara`/`super_admin`/`ketua_rw` (fresh). `p_from`/`p_to` tidak null, dinormalisasi ke tanggal 1 bulan, `p_to >= p_from`, rentang ≤ 24 bulan (`common.invalid_input`). Hasil: array jsonb berurutan `period, sort_order`, tiap elemen `{"period": "YYYY-MM-01", "component_id": uuid|null, "component_name": text|null, "billed": n, "paid": n, "outstanding": n, "waived": n}`. Sumber: `bill_items` join `bills` (`bill_type='ipl'`, `status <> 'cancelled'`, `period` dalam rentang, `estate_id` JWT); `paid` = status `paid`; `outstanding` = `unpaid`,`pending_verification`,`waiver_pending`; `waived` = `waived`; `billed` = jumlah keempat. Tagihan IPL tanpa item masuk satu baris per periode dengan `component_id = null` dan `component_name = null`. Nama komponen = `bill_items.name` bila `component_id` sama dipakai (salinan saat terbit), supaya nama lama tetap tampil.
  - `private.issue_receipt_for_payment(p_payment_id uuid, p_issued_by uuid default auth.uid()) returns public.receipts`: `create or replace` dengan badan sama persis seperti di `20261210002300_billing_engine.sql`, kecuali tiap elemen `v_items` mendapat kunci `'components'` = array `[{"name": text, "amount": n}]` dari `bill_items` tagihan itu bila ada (urut sama dengan tampil), selain itu `[]`. Alokasi pembayaran selalu penuh per tagihan, jadi item = jumlah tagihan.

- [ ] **Step 1: Tulis tes `096_…test.sql`.** Persiapan seperti T3 (tiga komponen, C-12 dikecualikan dari Sampah, terbitkan tagihan bulan berjalan; sisipkan tagihan lama tanpa item di bulan lalu Rp 150.000 status `paid`). Asersi:
  - laporan satu bulan: Kas `billed = 60*20000`, Sampah `billed = 59*35000`; setelah satu tagihan non-C-12 dilunasi (`bills.status='paid'` lewat peran postgres), `paid` Kas = 20000 dan `outstanding` = sisanya; jumlah `billed` semua baris bulan itu = `sum(bills.amount)` bulan itu.
  - tagihan `waived` masuk kolom `waived`; `cancelled` tidak muncul.
  - tagihan lama tanpa item muncul sebagai baris `component_id` null dengan `billed = 150000`.
  - ketua_rw boleh; sekretaris dan warga → `finance.insufficient_permission`; aal1 → `auth.mfa_required`; rentang 25 bulan dan `p_to < p_from` → `common.invalid_input`.
  - pengguna estate lain mendapat `[]`.
  - kuitansi: setelah `approve_payment` (atau langsung `issue_receipt_for_payment` pada pembayaran uji) untuk tagihan C-12, `snapshot->'items'->0->'components'` berisi 2 elemen dengan jumlah 115000; kuitansi untuk tagihan lama tanpa item berisi `components = []`.

- [ ] **Step 2: Jalankan** `pnpm exec supabase test db` → 096 GAGAL.

- [ ] **Step 3: Implementasikan migration.** Salin badan `issue_receipt_for_payment` dari file asal; hanya bagian `select coalesce(jsonb_agg(...)) into v_items` yang berubah.

- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` → hijau (seluruh suite, termasuk 018–029).

- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261220010400_billing_component_report_receipt.sql supabase/tests/096_billing_component_report_receipt.test.sql && git commit -m "[komponen-ipl] add component report and receipt component lines"`

---

### Task 5: Tipe dan lapisan API klien

**Files:**
- Modify: `src/lib/database.types.ts` (hasil `pnpm gen:types`)
- Modify: `src/features/billing/api.ts` (hapus `setBillingRate`; tambah di bawah)

**Interfaces:**
- Produces di `src/features/billing/api.ts`:
  ```ts
  export type BillingComponentRow = Database['public']['Tables']['billing_components']['Row'];
  export type BillItemRow = Database['public']['Tables']['bill_items']['Row'];
  export type ExemptionRow = Database['public']['Tables']['unit_component_exemptions']['Row'];
  export interface ComponentReportRow {
    period: string; component_id: string | null; component_name: string | null;
    billed: number; paid: number; outstanding: number; waived: number;
  }
  listBillingComponents(): Promise<BillingComponentRow[]>            // order sort_order, created_at
  upsertBillingComponent(input: { id?: string; name: string; isActive?: boolean }): Promise<string>
  setBillingRates(input: { effectiveFrom: string; items: Array<{ componentId: string; amount: number }>; note?: string }): Promise<number>
  listExemptions(): Promise<Array<ExemptionRow & { unit_label: string }>>   // join units(label), newest first
  addExemption(input: { unitId: string; componentIds: string[]; validFrom: string; validUntil?: string | null; reason: string }): Promise<string[]>
  revokeExemption(id: string): Promise<void>
  listBillItems(billIds: string[]): Promise<BillItemRow[]>            // [] bila billIds kosong
  getComponentReport(from: string, to: string): Promise<ComponentReportRow[]>
  ```
  dan `ReceiptSnapshotData.items[].components?: Array<{ name: string; amount: number }>`.
  `listBillingRates()` tetap, kini mengembalikan baris dengan `component_id`.

- [ ] **Step 1:** `pnpm exec supabase db reset && pnpm gen:types`; pastikan diff `database.types.ts` memuat tiga tabel baru, `set_billing_rates`, `get_component_report`, dll.
- [ ] **Step 2:** Tulis fungsi API di atas dengan pola yang ada (`supabase.rpc(...)`, `if (error) throw error`).
- [ ] **Step 3:** Jalankan `pnpm typecheck` → hanya error di `BillingRatesPage.tsx` (memakai `setBillingRate` yang dihapus); diperbaiki di T6.
- [ ] **Step 4: Commit** (bila diminta): `git add src/lib/database.types.ts src/features/billing/api.ts && git commit -m "[komponen-ipl] add component API layer and regenerate types"`

---

### Task 6: Halaman Tarif IPL: formulir Rincian IPL

**Files:**
- Modify: `src/features/billing/BillingRatesPage.tsx`, `src/features/billing/BillingRatesPage.test.tsx`, `src/locales/id.json`

**Interfaces:**
- Consumes: `listBillingComponents`, `listBillingRates`, `upsertBillingComponent`, `setBillingRates`, `generateMonthlyBills` (T5).
- Perilaku: kartu "Rincian IPL": satu baris per komponen aktif (nama dapat diubah, nominal `MoneyInput`, tombol Nonaktifkan), tombol "Tambah komponen" (baris baru tanpa id, disimpan lewat `upsertBillingComponent` sebelum `setBillingRates`), input bulan "Berlaku mulai bulan", catatan, total hidup "Total IPL penuh", tombol "Simpan Rincian IPL". Nominal awal tiap baris = tarif berlaku bulan itu. Kartu "Terbitkan Tagihan Bulanan" tidak berubah. Riwayat tarif dikelompokkan per `effective_from` dengan rincian per komponen. Tautan ke "Pengecualian Rumah" dan "Laporan Komponen".

- [ ] **Step 1: Tulis ulang tes** (mock `./api` dengan `listBillingComponents` mengembalikan Kas 20000/Security 95000/Sampah 35000 dan `listBillingRates` sesuai). Asersi:
  - menampilkan tiga baris komponen dan teks total `150.000`.
  - mengubah nominal Sampah menjadi 0 menonaktifkan tombol simpan dan menampilkan pesan; mengubah Security ke 100000 mengubah total menjadi `155.000`.
  - klik "Simpan Rincian IPL" memanggil `setBillingRates` dengan `{ effectiveFrom: /^\d{4}-\d{2}-01$/, items: [3 item] }`.
  - "Tambah komponen" lalu isi nama dan nominal memanggil `upsertBillingComponent` lalu `setBillingRates` dengan 4 item.
  - "Nonaktifkan" memanggil `upsertBillingComponent({ id, name, isActive: false })`.
  - tombol "Terbitkan Tagihan Bulan Ini" tetap memanggil `generateMonthlyBills('est-1', /^\d{4}-\d{2}-01$/)`.
- [ ] **Step 2:** `pnpm exec vitest run src/features/billing/BillingRatesPage.test.tsx` → GAGAL.
- [ ] **Step 3:** Implementasikan halaman dan kunci `id.json` (`billing.components.*`).
- [ ] **Step 4:** `pnpm exec vitest run src/features/billing/BillingRatesPage.test.tsx && pnpm typecheck` → hijau.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing/BillingRatesPage.tsx src/features/billing/BillingRatesPage.test.tsx src/locales/id.json && git commit -m "[komponen-ipl] manage IPL components in the tariff page"`

---

### Task 7: Halaman Pengecualian Rumah

**Files:**
- Create: `src/features/billing/ComponentExemptionsPage.tsx`, `src/features/billing/ComponentExemptionsPage.test.tsx`, `src/routes/_admin/admin/tagihan/pengecualian.tsx`
- Modify: `src/components/layout/navigation.ts` (entri `ADMIN_ACCESS` `'/admin/tagihan/pengecualian': ['super_admin', 'bendahara']` dan item menu di grup `master` setelah `rates`, ikon dari `@/components/icons`, `labelKey: 'exemptions'`), `src/locales/id.json` (nav + teks), `src/routeTree.gen.ts` (otomatis dari plugin router; jalankan `pnpm dev` sebentar atau `pnpm exec tsr generate` bila tersedia; jangan edit tangan)

**Interfaces:**
- Consumes: `listExemptions`, `addExemption`, `revokeExemption`, `listBillingComponents` (T5), `listUnits` dari `@/features/structure/api`.
- Perilaku: tabel (Rumah, Komponen, Mulai, Sampai, Alasan, Status Aktif/Dicabut/Berakhir, tombol Cabut untuk yang aktif). Dialog "Tambah pengecualian": pilih rumah, centang satu atau lebih komponen, bulan mulai (≥ bulan berjalan), bulan akhir opsional, alasan (≥ 5 karakter, petunjuk "Jangan memuat NIK atau data identitas"); pratinjau "Tagihan rumah ini menjadi Rp X" = total komponen aktif dikurangi yang dicentang (dihitung dari tarif berlaku di `listBillingRates`); peringatan bila bulan mulai = bulan berjalan: "Tagihan bulan ini yang sudah terbit tidak berubah."

- [ ] **Step 1: Tulis tes** (mock api): tabel menampilkan pengecualian dengan label rumah; submit dialog memanggil `addExemption({ unitId, componentIds: [sampahId], validFrom: 'YYYY-MM-01', validUntil: null, reason })`; alasan 3 karakter memblokir submit; pratinjau menampilkan `115.000` saat Sampah dicentang pada total 150.000; klik Cabut memanggil `revokeExemption(id)` setelah konfirmasi; baris yang dicabut tidak punya tombol Cabut.
- [ ] **Step 2:** `pnpm exec vitest run src/features/billing/ComponentExemptionsPage.test.tsx` → GAGAL.
- [ ] **Step 3:** Implementasikan halaman, rute (`createFileRoute('/_admin/admin/tagihan/pengecualian')`), akses, menu, teks.
- [ ] **Step 4:** Jalankan tes halaman, `pnpm typecheck`, dan `pnpm exec vitest run src/components/layout` → hijau.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing/ComponentExemptionsPage.tsx src/features/billing/ComponentExemptionsPage.test.tsx src/routes/_admin/admin/tagihan/pengecualian.tsx src/routeTree.gen.ts src/components/layout/navigation.ts src/locales/id.json && git commit -m "[komponen-ipl] add per-unit exemptions page"`

---

### Task 8: Halaman Laporan Komponen

**Files:**
- Create: `src/features/billing/ComponentReportPage.tsx`, `src/features/billing/ComponentReportPage.test.tsx`, `src/routes/_admin/admin/tagihan/komponen.tsx`
- Modify: `src/components/layout/navigation.ts` (`'/admin/tagihan/komponen': ['super_admin', 'bendahara', 'ketua_rw']`; item menu grup `finance` setelah `bills`, `labelKey: 'component_report'`), `src/locales/id.json`, `src/routeTree.gen.ts` (otomatis)

**Interfaces:**
- Consumes: `getComponentReport` (T5).
- Perilaku: pilih "Dari bulan" dan "Sampai bulan" (default 6 bulan terakhir), tabel satu baris per periode × komponen dengan kolom Ditagih, Lunas, Belum bayar, Dibebaskan, subtotal per periode dan baris total keseluruhan; baris `component_id` null dilabeli "Tanpa rincian (tagihan lama)"; ringkasan kartu total Ditagih/Lunas/Belum bayar; keadaan kosong dan galat memakai `EmptyState`; rentang > 24 bulan memblokir tombol Tampilkan dengan pesan.

- [ ] **Step 1: Tulis tes:** mock `getComponentReport` dengan baris Kas, Sampah, dan satu baris tanpa rincian; asersi teks `Iuran Sampah`, label "Tanpa rincian", total Ditagih = jumlah semua baris (`155.000` pada data uji), perubahan bulan memanggil `getComponentReport('2026-07-01', '2026-12-01')`-style (`/^\d{4}-\d{2}-01$/` kedua argumen), rentang 25 bulan menonaktifkan tombol.
- [ ] **Step 2:** `pnpm exec vitest run src/features/billing/ComponentReportPage.test.tsx` → GAGAL.
- [ ] **Step 3:** Implementasikan halaman, rute, akses, menu, teks.
- [ ] **Step 4:** Tes halaman + `pnpm typecheck` → hijau.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing/ComponentReportPage.tsx src/features/billing/ComponentReportPage.test.tsx src/routes/_admin/admin/tagihan/komponen.tsx src/routeTree.gen.ts src/components/layout/navigation.ts src/locales/id.json && git commit -m "[komponen-ipl] add component income report page"`

---

### Task 9: Rincian komponen pada tagihan dan kuitansi

**Files:**
- Create: `src/features/billing/BillBreakdown.tsx`, `src/features/billing/BillBreakdown.test.tsx`
- Modify: `src/features/billing/ResidentBillsPage.tsx` (di bawah deskripsi tagihan, baris ~137), `src/features/billing/AdminBillsPage.tsx` (rincian tagihan di dialog/baris detail), `src/features/billing/ReceiptPdf.tsx` (sub-baris, ~baris 133), `src/features/billing/ReceiptDetailPage.tsx` bila menampilkan item

**Interfaces:**
- Consumes: `listBillItems(billIds)` (T5), `ReceiptSnapshotData.items[].components`.
- Produces: `export function BillBreakdown(props: { items: Array<{ name: string; amount: number }> }): JSX.Element | null`: mengembalikan `null` bila `items.length === 0` atau hanya satu baris yang namanya sama dengan label tagihan; selain itu daftar kecil "Nama … Rp X" memakai `<Money>`.

- [ ] **Step 1: Tulis tes `BillBreakdown.test.tsx`:** 3 item merender 3 baris dengan nominal; daftar kosong merender tidak ada apa-apa. Tambah satu tes di `ResidentBillsPage.test.tsx` (mock `listBillItems`): tagihan dengan item Kas/Security menampilkan "Iuran Kas"; tagihan tanpa item tidak menampilkan daftar dan tidak error. Tambah tes untuk `ReceiptPdf` helper bila ada fungsi murni yang menyusun baris; jika tidak, cukup tes render `items[].components`.
- [ ] **Step 2:** `pnpm exec vitest run src/features/billing` → GAGAL pada tes baru.
- [ ] **Step 3:** Implementasikan `BillBreakdown`, ambil item dengan satu `useQuery(['billing','items', billIds])` per halaman (bukan per baris), sisipkan di halaman-halaman tadi dan `ReceiptPdf`.
- [ ] **Step 4:** `pnpm exec vitest run src/features/billing && pnpm typecheck` → hijau.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing && git commit -m "[komponen-ipl] show component breakdown on bills and receipts"`

---

### Task 10: Dokumen proyek, e2e, verifikasi akhir

**Files:**
- Modify: `docs/README.md` (tambah D45 setelah D44 dan beri catatan "diubah oleh D45" pada D04), `docs/01-prd.md` (BR12.1 diubah; BR12.11 baru: komponen, pengecualian, laporan), `docs/04-database-schema.md` (tabel baru, kolom `billing_rates.component_id`, trigger, fungsi), `docs/05-security.md` §4 (baris `billing_components`, `unit_component_exemptions`, `bill_items`, ubah baris `billing_rates` ke RPC `set_billing_rates`), `docs/07-api-backend.md` (RPC baru), `docs/CHANGELOG-DOCS.md` (entri bertanggal 2026-12-16), `docs/superpowers/specs/2026-12-16-komponen-tarif-ipl-design.md` (empat migration/tes, `add_unit_component_exemption` menerima `uuid[]`, trigger pengisi `component_id`)
- Modify: `e2e/menu-access.spec.ts` (daftar path admin ke-6 peran: tambah `/admin/tagihan/pengecualian` dan `/admin/tagihan/komponen` mengikuti `ADMIN_ACCESS`)
- Modify (bila perlu): `e2e/billing-payment.spec.ts`

- [ ] **Step 1:** Perbarui dokumen. Isi D45 (satu baris tabel, format seperti D44): komponen IPL, pengecualian manual per rumah, laporan per komponen; "Pengurus"; alasan: tagihan sesuai layanan yang dinikmati rumah.
- [ ] **Step 2:** Perbarui `e2e/menu-access.spec.ts`; jalankan `pnpm exec playwright test e2e/menu-access.spec.ts` (butuh stack lokal + dev server pada port yang tidak bentrok dengan milik pengguna; ikuti `playwright.config.ts`). Bila e2e tidak bisa dijalankan di lingkungan ini, laporkan dengan jelas.
- [ ] **Step 3: Verifikasi akhir (jalankan semuanya, laporkan keluaran):** `pnpm lint && pnpm typecheck && pnpm test`, `pnpm exec supabase db reset && pnpm exec supabase test db`, `git status` (hanya file rencana yang berubah), lalu cek manual cepat di browser lokal: Rincian IPL (150.000 = 20.000+95.000+35.000), tambah pengecualian Sampah, terbitkan tagihan → rumah itu 115.000, buka Laporan Komponen.
- [ ] **Step 4:** Hentikan hanya server dan stack Supabase yang Anda mulai.
- [ ] **Step 5: Commit** (bila diminta): `git add docs e2e && git commit -m "[komponen-ipl] document component tariffs and extend menu access e2e"`

---

## Di luar rencana ini

- Panduan PDF (`docs/panduan-*.pdf`, `docs/kenali-fitur-satupagar.pdf`) tidak dibuat ulang; skrip pembuatnya ada di folder scratch sesi sebelumnya. Perbarui bila diminta setelah fitur selesai.
- Kategori kas per komponen dan pembayaran sebagian tidak termasuk (spec §2).
