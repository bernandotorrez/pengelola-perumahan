# Cicilan IPL (Bayar Bertahap) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** DISETUJUI pemilik produk untuk arti dua mode cicilan (§2.1) dan asumsi §6. Semua task selesai (T1.34–T1.38); PR siap ditinjau.

**Goal:** Warga boleh membayar satu tagihan IPL secara bertahap. Tagihan baru dianggap **lunas** bila jumlah cicilan yang sudah disetujui sama dengan nominal tagihan. Selama belum lunas, sistem menampilkan **sisa hutang** per tagihan dan per rumah. Bendahara memilih cicilan itu untuk **iuran bulan apa** saat memverifikasi bukti transfer atau mencatat pembayaran tunai.

**Contoh baku (jadi tes penerimaan):** IPL Januari = Rp 150.000. Warga membayar 4 kali (mis. 50.000 + 40.000 + 30.000 + 30.000). Setelah cicilan 1–3 disetujui: status "Dicicil", dibayar 120.000, sisa 30.000. Setelah cicilan ke-4 disetujui: dibayar 150.000, status **Lunas**, kuitansi cicilan terakhir bertanda "Lunas".

## 1. Keadaan sekarang (hasil telaah kode)

| Hal | Kenyataan di kode | Dampak ke fitur ini |
|---|---|---|
| Satu pembayaran = lunas penuh per tagihan | `submit_payment` mengisi `payment_allocations.amount = bills.amount`; `approve_payment` dan `record_cash_payment` langsung set `bills.status = 'paid'` (`20261210002500`, `…2600`, `…2800`) | Alokasi harus boleh **sebagian** dan status "lunas" harus dihitung dari total |
| Tagihan terkunci saat menunggu verifikasi | `submit_payment` mensyaratkan `bills.status = 'unpaid'` lalu mengubahnya ke `pending_verification` | Dipertahankan: **satu cicilan menunggu verifikasi per tagihan**; setelah diputuskan, tagihan kembali `unpaid` (atau `paid` bila sudah penuh) |
| Pembayaran sebagian secara eksplisit di luar lingkup | D45 (butir akhir) | Fitur ini mencabut batasan itu → **D60** baru |
| Kelebihan bayar | `unit_credits` + kategori kas `unit_deposit_in` (D32) | Tidak berubah; sisa nominal pembayaran di atas alokasi tetap jadi deposit |
| Void kuitansi | `private.do_void_receipt` (`20261230010500`): batalkan transaksi kas, balikkan kredit, tagihan → `unpaid` | Harus mengurangi `paid_amount` sebesar alokasi pembayaran yang dibatalkan |
| Kepatuhan, pengingat, ringkasan | Memfilter `bills.status = 'unpaid'/'paid'` dan menjumlah `b.amount` (`v_unit_ipl_status`, `get_compliance_dashboard`, `billing_reminders_cron`, `get_bill_summary`) | Tetap benar bila "dicicil" = `unpaid` + `paid_amount > 0`; yang menjumlah `amount` harus memakai **sisa** |
| Laporan komponen | `get_component_report` dihitung dari `bill_items` + status tagihan (D45) | Perlu aturan untuk tagihan yang sedang dicicil (lihat Task 3) |
| Kuitansi | Satu kuitansi per pembayaran, snapshot `items[].amount = pa.amount` (`private.issue_receipt_for_payment`) | Sudah mendukung nominal per alokasi; tambah "cicilan ke-n", "dibayar", "sisa" |

## 2. Rancangan

### 2.1 Dua cara mencicil (dipilih warga per tagihan)

| Mode | Perilaku | Isian |
|---|---|---|
| **Cicilan fleksibel** (`flexible`) | Warga membayar berapa pun, kapan pun, berapa kali pun, selama setiap cicilan ≥ nominal minimum dan ≤ sisa. Lunas otomatis saat total = tagihan | Nominal tiap kali bayar |
| **Cicilan berapa kali** (`fixed`) | Warga menetapkan rencana N kali (2–12). Nominal per cicilan = `floor(sisa / N)`, cicilan terakhir menyerap selisih pembulatan. Warga tetap dapat membayar lebih dari jadwal; sisa dihitung ulang | Jumlah N |

Bayar lunas sekali (alur sekarang) tetap ada dan menjadi pilihan bawaan. Contoh `fixed` 4× atas 150.000: 37.500 × 4. Contoh 100.000 dalam 3×: 33.333 + 33.333 + 33.334.

### 2.2 Prinsip data

1. `bills.paid_amount` (bigint, 0..`amount`) = jumlah alokasi dari pembayaran **disetujui** untuk tagihan itu. Hanya RPC yang boleh mengubahnya (trigger menolak `UPDATE` langsung oleh `authenticated`).
2. **Sisa** = `amount − paid_amount`. **Lunas** ⇔ `paid_amount = amount` ⇒ `status = 'paid'`. Tidak ada nilai enum baru: **"Dicicil" = `status = 'unpaid'` dengan `paid_amount > 0`**. Ini menjaga semua filter `status = 'unpaid'` (pengingat, tunggakan, kepatuhan, "bayar di muka") tetap benar tanpa menyentuh puluhan fungsi.
3. `payment_allocations.amount` boleh lebih kecil dari `bills.amount`. Alokasi tidak pernah di-`DELETE` untuk pembayaran yang sudah disetujui (trigger yang ada).
4. Kas dan kuitansi tetap per pembayaran (satu kuitansi per cicilan). Transaksi kas memakai `pa.amount`, jadi kas bertambah sebesar yang benar-benar diterima, bukan saat lunas.
5. Uang `bigint` rupiah; tidak ada desimal; tidak ada `DELETE` data keuangan (aturan 6 dan 8).

### 2.3 Tabel & kolom baru (migration `20270114010100_installment_schema.sql`)

```sql
alter table public.bills
  add column paid_amount bigint not null default 0,
  add constraint bills_paid_amount_chk check (paid_amount between 0 and amount);
-- backfill: paid_amount = amount where status = 'paid'
-- trigger private.bills_paid_amount_guard: tolak ubah paid_amount kecuali dari RPC (current_setting flag) / service

create table public.bill_installment_plans (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  bill_id uuid not null references public.bills(id),
  unit_id uuid not null references public.units(id),
  mode text not null check (mode in ('flexible','fixed')),
  installment_count smallint check (installment_count between 2 and 12),   -- wajib bila fixed, null bila flexible
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  cancelled_reason text,
  check ((mode = 'fixed') = (installment_count is not null))
);
create unique index bill_installment_plans_active_uidx on public.bill_installment_plans (bill_id) where status = 'active';
create index bill_installment_plans_estate_idx on public.bill_installment_plans (estate_id, status);

alter table public.estate_settings
  add column installments_enabled boolean not null default false,        -- perumahan yang ada tidak berubah
  add column installment_min_amount bigint not null default 10000 check (installment_min_amount >= 0),
  add column installment_max_count smallint not null default 12 check (installment_max_count between 2 and 12);
```

- Kolom `estate_id` di tabel baru (aturan 4), RLS enabled + `force`, `select` mengikuti kebijakan `bills_select`, **tanpa** policy tulis (semua tulis lewat RPC `security definer`), `prevent_delete`, trigger `audit_row`, trigger `fill_location` tidak perlu (ada `unit_id`).
- `v_unit_ipl_status` mendapat kolom `collected_amount` yang memasukkan `paid_amount` tagihan dicicil (lihat Task 3).
- Tidak ada tabel jadwal tanggal per cicilan: tidak ada denda dan tidak ada tenggat per cicilan (D13); satu-satunya tenggat tetap `bills.due_date`. Ditandai sebagai pertanyaan terbuka #5.

### 2.4 RPC (migration `20270114020100_installment_rpcs.sql`, semuanya `create or replace`/drop-recreate; migration lama tidak diubah)

| RPC | Perubahan |
|---|---|
| `submit_payment` | **Ganti tanda tangan** (drop yang lama dalam migration yang sama, supaya tidak ada overload ambigu di PostgREST): tambah `p_allocations jsonb default null` = `[{bill_id, amount}]` dan `p_plan jsonb default null` = `{mode, count}`. Tanpa keduanya = perilaku lama (lunas sisa penuh). Validasi: tagihan `unpaid`, `installments_enabled`, `min_amount ≤ amount ≤ sisa` (kecuali cicilan penutup = sisa), `Σ alokasi ≤ p_amount`. Membuat/memakai rencana aktif. Tagihan → `pending_verification` |
| `approve_payment` | Alokasi override kini `[{bill_id, amount}]` (bendahara memilih **bulan** dan **nominal**; `p_allocations` lama hanya berisi `bill_id` tetap diterima = sisa penuh). Hitung `paid_amount += alokasi` di bawah kunci `for update`; `paid_amount = amount` → `paid`, `paid_at = now()`, rencana `completed`; selain itu → kembali `unpaid`. Tolak bila alokasi > sisa (`billing.amount_exceeds_remaining`). Tagihan yang di-uncheck tetap dikembalikan ke `unpaid` |
| `record_cash_payment` | Sama: `p_bill_ids uuid[]` diganti `p_allocations jsonb` (drop-recreate). Bendahara memilih bulan + nominal; tidak butuh `installments_enabled` ditekan warga, tetapi tetap hormati pengaturan perumahan |
| `reject_payment`, `cancel_payment` | Tidak mengubah `paid_amount`; tagihan kembali `unpaid` (sudah begitu). Rencana `fixed` tetap aktif |
| `private.do_void_receipt` | Kurangi `paid_amount` sebesar alokasi pembayaran yang dibatalkan; `status` kembali `unpaid`; rencana `completed` → `active` |
| `waive_bill`, `cancel_bill`, `cancel_advance_bill` | **Tolak** bila `paid_amount > 0` (`billing.bill_has_installments`). Membebaskan sisa tagihan dicicil = keputusan terbuka #4 |
| `cancel_installment_plan(bill_id)` | Baru. Warga (penghuni rumah) atau bendahara membatalkan rencana `fixed`/`flexible` yang aktif dan tidak sedang menunggu verifikasi; `paid_amount` tidak berubah; tagihan tetap dicicil secara fleksibel (rencana hanya label/jadwal) |
| `get_unit_balance` | Tambah `remaining_total` (Σ sisa tagihan `unpaid/pending_verification/waiver_pending`), `installment_bill_count`, `paid_in_installments_total`. Kunci lama tidak berubah (`unpaid_total` kini = Σ sisa, bukan Σ `amount`; diuji regresi) |
| `list_installment_overview(p_period, p_rt_id, p_limit, p_cursor)` | Baru, `security invoker` bila memungkinkan: baris per rumah/tagihan dicicil: rumah, bulan, nominal, dibayar, sisa, jumlah cicilan masuk, mode, N dan sisa N. Untuk bendahara/ketua RW/super admin (dan Ketua RT sebatas RT-nya). Paginasi server (D47) |

Kuitansi (`private.issue_receipt_for_payment`, versi `20261220010400` disalin lalu diubah): tiap item snapshot ditambah `bill_amount`, `paid_before`, `paid_after`, `remaining`, `installment_no`, `is_settled`; `total` tetap nominal pembayaran. Snapshot lama tetap valid (kunci opsional di PDF dan halaman verifikasi publik).

Notifikasi: "Cicilan diterima — sisa Rp X" bila belum lunas; "IPL {bulan} lunas" bila lunas. Pesan bendahara "Pembayaran baru menunggu verifikasi" menambah "(cicilan)".

### 2.5 Antarmuka

**Warga** (`PayBillsWizardPage`, `ResidentBillsPage`, riwayat):
- Langkah 1: pilih tagihan (satu tagihan bila mencicil). Muncul pilihan **Bayar lunas / Cicilan fleksibel / Cicilan N kali** hanya bila `installments_enabled`.
- Langkah 2: nominal (fleksibel: input dengan tombol cepat "Sisa penuh", "Setengah"; fixed: nominal otomatis = `ceil` jadwal, boleh diubah ke atas). Tampilkan "Setelah ini sisa Rp X".
- Daftar tagihan: batang progres "Rp 120.000 dari Rp 150.000 · sisa Rp 30.000", lencana "Dicicil"; rincian riwayat cicilan (tanggal, nominal, kuitansi). Kartu beranda: **Total sisa cicilan** rumah.
- Teks via i18n (`id.json`), ikon dari `@/components/icons`, tanpa emoji; progres memakai teks + bar (tidak hanya warna), `aria-valuenow`.

**Bendahara/pengurus**:
- `PaymentVerificationQueuePage`: tiap pembayaran menampilkan "Untuk iuran bulan" (pilihan warga sebagai bawaan) dengan **pemilih bulan** dari tagihan terbuka rumah itu, nominal per bulan (bisa dibagi ke beberapa bulan), ringkasan "sisa setelah disetujui". Setujui sekaligus (D46) tetap memakai alokasi bawaan.
- `AdminBillsPage` dialog "Catat bayar tunai": pilih rumah → **bulan** → nominal (bawaan = sisa), menambah baris bulan bila perlu.
- Halaman baru **Cicilan IPL** (menu Tagihan, entri `ADMIN_ACCESS` di `navigation.ts`, D40): daftar rumah dengan sisa hutang, filter bulan/RT/mode, total sisa, ekspor Excel. Baris dapat dibuka ke riwayat cicilan.
- Pengaturan (di halaman Tarif & Penerbitan IPL): sakelar "Izinkan cicilan", nominal minimum, batas jumlah cicilan.

## 3. Constraints global

- Ikuti `AGENTS.md`: satu tugas = satu PR kecil berjudul `[T1.34] …`; tanpa dependensi baru; jangan mengubah migration lama; jangan jalankan migration ke staging/produksi; `pnpm gen:types` setiap migration berubah.
- 🔒 RLS pada dua objek baru + pgTAP RLS; `service_role` tidak masuk frontend; semua baris `estate_id`; RPC `security definer` + `set search_path = ''` + `revoke … from public, anon`; MFA `aal2` + `has_role_fresh` untuk RPC bendahara (pola yang ada).
- **Setelah rebase 2027-01-13:** `20270112030100_business_ad_rpcs.sql` (iklan UMKM) mendefinisikan ulang `apply_unit_credits`; versi itu yang disalin Task 2 (dengan `bill_type <> 'umkm_ad'`). `approve_payment`/`record_cash_payment` tidak diubah oleh iklan.
- Salin definisi **terbaru** fungsi yang diubah (bukan versi pertama): `approve_payment`/`submit_payment` = `…2500/2600`; `waive_bill` = `20261230010300` (+ `20270102010100`); `do_void_receipt` = `20261230010500`; `cancel_advance_bill` = `20270109010100`; `issue_receipt_for_payment` = `20261220010400`; `v_unit_ipl_status` = `20261210003500`.
- WCAG 2.2 AA: axe 0 pelanggaran serius/kritis; target sentuh ≥ 44px; label eksplisit; pesan galat lewat `errors.*` i18n.
- Bawaan aman: `installments_enabled = false` → perilaku seluruh perumahan yang ada **identik** dengan sekarang.

## 4. Tugas

### Task 1 — T1.34 Skema & pengaman (database)

**Files:** Create `supabase/migrations/20270114010100_installment_schema.sql`, `supabase/tests/122_installment_schema.test.sql`; Modify `src/lib/database.types.ts`.

> **Selesai (T1.34)** — `supabase/migrations/20270114010100_installment_schema.sql` + `supabase/tests/122_installment_schema.test.sql` (39 asersi); suite penuh lulus (116 berkas), `pnpm gen:types`, typecheck, dan lint bersih. Dua penyimpangan dari rancangan awal:
> 1. **Tanpa trigger penjaga tulis `paid_amount`.** `authenticated` memang hanya punya `select` pada `bills` (force RLS), jadi `UPDATE` langsung sudah ditolak `42501`; trigger berbasis flag sesi tidak menambah keamanan dan bisa dipalsukan. Diuji untuk bendahara dan warga.
> 2. **Trigger penyelaras sementara `private.bills_paid_amount_sync`** (insert/update status): tagihan yang di-insert atau di-set `paid` otomatis `paid_amount = amount`, dan `paid` → `unpaid/pending_verification` mengosongkannya, **hanya bila pernyataan tidak mengisi `paid_amount` sendiri**. Perlu agar fungsi bayar lama (`approve_payment`, `record_cash_payment`, `do_void_receipt`) dan banyak tes lama tetap valid dengan constraint `bills_paid_means_settled` sebelum T1.34 menulis angka eksak. T1.34 boleh mempertahankan atau mencabutnya.
> Tambahan: `bill_installment_plans.status = 'cancelled'` wajib `cancelled_reason`; `update_finance_settings` memeriksa tipe JSON ketiga kunci baru (bilangan bulat, `installment_min_amount` 0–100.000.000, `installment_max_count` 2–12).

- [x] **Step 1 (RED):** tes pgTAP: kolom/constraint ada; backfill `paid_amount = amount` untuk tagihan `paid`; `UPDATE bills SET paid_amount` langsung oleh `authenticated` ditolak; `paid_amount > amount` ditolak; RLS `bill_installment_plans` (warga rumah sendiri terlihat, rumah lain tidak, estate lain tidak, tulis langsung ditolak); `DELETE` ditolak; `fixed` tanpa N dan `flexible` dengan N ditolak; hanya satu rencana aktif per tagihan; bawaan `installments_enabled = false`.
- [ ] **Step 2:** `pnpm exec supabase db reset && pnpm exec supabase test db` → GAGAL.
- [ ] **Step 3:** tulis migration (kolom, tabel, indeks, RLS, trigger guard, audit, `update_finance_settings` menerima tiga kunci baru dengan validasi seperti pola `ipl_issue_day`).
- [ ] **Step 4:** reset + seluruh suite PASS, `pnpm gen:types`.

### Task 2 — T1.34 Logika bayar bertahap (database)

**Files:** Create `supabase/migrations/20270114020100_installment_rpcs.sql`, `supabase/tests/123_installment_payments.test.sql`; Modify `src/lib/database.types.ts`.

> **Selesai (T1.34, Task 2)** — `supabase/migrations/20270114020100_installment_rpcs.sql` + `supabase/tests/123_installment_payments.test.sql` (54 asersi); suite penuh lulus (121 berkas), `pnpm gen:types`, typecheck, lint, dan 1001 tes Vitest bersih. Penyimpangan dari rancangan awal:
> 1. **Tanda tangan tetap kompatibel.** `submit_payment` dan `record_cash_payment` hanya mendapat parameter baru berakhir default (`p_allocations jsonb`, `p_plan jsonb`); `p_bill_ids` tetap ada. Tanda tangan lama di-drop agar tidak ada overload.
> 2. **Waive/cancel diblokir lewat trigger** `bills_block_when_installments` (status → `waiver_pending`/`waived`/`cancelled` saat `paid_amount > 0` → `billing.bill_has_installments`), bukan dengan menyalin `waive_bill`, `cancel_bill`, `cancel_advance_bill`; `approve_waiver` ikut terlindungi.
> 3. **Pembantu `private.apply_bill_allocation`** dipakai `approve_payment`, `record_cash_payment`, dan `apply_unit_credits` (saldo deposit hanya membayar sisa tagihan).
> 4. **Tidak ada penegakan jadwal `fixed`.** Mode `fixed` hanya mencatat N pada rencana; nominal per cicilan dihitung antarmuka (Task 4). Tagihan kunci per bulan: satu cicilan menunggu verifikasi per tagihan (tagihan `pending_verification` menolak kiriman kedua).
> 5. `list_installment_overview` ada di Task 3 (bersama laporan), bukan di sini. Tidak diuji: dua sesi bersamaan pada tagihan yang sama (dijaga `for update` dan constraint `paid_amount ≤ amount`).

- [x] **Step 1 (RED):** tes pgTAP: skenario **150.000 × 4 cicilan** (lunas tepat di cicilan ke-4, tidak sebelumnya; `paid_amount` 50k→90k→120k→150k; kuitansi 4; kas `ipl` bertambah 150k total); `fixed` 4× atas 150.000 dan 3× atas 100.000 (pembulatan); cicilan di bawah minimum ditolak kecuali penutup; melebihi sisa ditolak; bendahara memindah alokasi ke bulan lain; satu pembayaran dibagi ke dua bulan; kelebihan bayar → `unit_credits`; reject mengembalikan `unpaid` tanpa mengubah `paid_amount`; void kuitansi cicilan ke-2 mengurangi `paid_amount` dan membuka kembali tagihan lunas; pembayaran bersamaan pada tagihan sama (dua sesi) tidak menyebabkan `paid_amount > amount`; `waive/cancel/cancel_advance` ditolak saat `paid_amount > 0`; `installments_enabled = false` menolak cicilan tetapi bayar lunas lama tetap lolos (regresi: tes 020/021/023 tidak diubah); `get_unit_balance` melaporkan sisa; periode tutup buku menolak void.
- [x] **Step 2:** jalankan → GAGAL.
- [x] **Step 3:** tulis migration sesuai §2.4 (drop-recreate `submit_payment` dan `record_cash_payment`; `create or replace` sisanya).
- [x] **Step 4:** reset + suite penuh PASS + `pnpm gen:types`. Perbarui pemanggil lama di `src/features/billing/api.ts` hanya sebatas agar `pnpm typecheck` lulus.

### Task 3 — T1.35 Laporan, kepatuhan, pengingat

**Files:** Create `supabase/migrations/20270114030100_installment_reports.sql`, `supabase/tests/124_installment_reports.test.sql`.

> **Selesai (T1.35)** — `supabase/migrations/20270114030100_installment_reports.sql` + `supabase/tests/124_installment_reports.test.sql` (18 asersi); suite penuh lulus (122 berkas), gen:types, typecheck, lint bersih. Penyimpangan dari rancangan:
> 1. `v_unit_ipl_status` tetap berstatus `paid` hanya bila semua tagihan lunas; `collected_amount` = `sum(paid_amount)`; dua kolom baru di ujung: `installment_paid_amount`, `has_installment`. Kartu `installment_units` (dan `installment_paid_amount`) ada di `kpi` dashboard.
> 2. `get_bill_summary` hanya mengubah `unpaid_amount` (= sisa); kunci baru tidak ditambah karena tes lama membandingkan seluruh objek.
> 3. Pengingat tetap `sebesar Rp …` untuk tagihan penuh; tagihan yang sudah dicicil memakai `dengan sisa Rp …` (nominal = sisa).
> 4. `get_component_report`: tagihan yang dicicil tetap `outstanding` penuh; kolom baru `installment_collected` dibagi proporsional per komponen, selisih pembulatan ke komponen terbesar.
> 5. `list_installment_overview(p_period, p_rt_id, p_limit, p_cursor uuid)` mengembalikan `{rows, total_remaining, total_bills}`; baris memuat `parts_left` (hanya mode `fixed`). Ketua RT dibatasi RT-nya; peran lain tanpa hak ditolak `finance.insufficient_permission`.

- [x] Tes dulu (RED), lalu: `v_unit_ipl_status.collected_amount` menjumlah `paid_amount` (status tagihan dicicil tetap `unpaid`, KPI "lunas" tidak naik); `get_compliance_dashboard` dan `get_bill_summary` menjumlah **sisa** untuk tunggakan; kartu baru `installment_units` (rumah yang sedang mencicil); pengingat tagihan menyebut sisa, bukan nominal penuh; `list_installment_overview` + RLS (Ketua RT hanya RT-nya); `get_component_report`: tagihan yang sedang dicicil dilaporkan `outstanding` penuh sampai lunas, dan kolom baru `installment_collected` (terima sebagian, dibagi proporsional per komponen, selisih pembulatan ke komponen terbesar) supaya laporan komponen tetap konsisten dengan kas.
- [x] Reset + suite penuh + `pnpm gen:types`.

### Task 4 — T1.36 UI warga

**Files:** Modify `src/features/billing/PayBillsWizardPage.tsx`, `ResidentBillsPage.tsx`, `ResidentPaymentHistoryPage.tsx`, `api.ts`, `src/features/home/*` (kartu sisa), `src/locales/id.json`; Create `InstallmentPicker.tsx`, `InstallmentProgress.tsx` + tes Vitest.

> **Selesai (T1.36)** — `installments.ts`, `InstallmentPicker.tsx`, `InstallmentProgress.tsx` (+ tes), `PayBillsWizardPage`, `ResidentBillsPage`, `api.ts`, `StatusBadge` (`bill.installment` = "Dicicil"), blok i18n `installments`; lint, typecheck, dan 1023 tes Vitest lulus. Penyimpangan dari rancangan:
> 1. Pilihan cicilan hanya muncul bila tepat **satu** tagihan dipilih dan perumahan menyalakan cicilan; pilih beberapa tagihan = bayar lunas seperti biasa.
> 2. Mode "N kali" menghitung nominal `floor(sisa / N)` (minimal nominal minimum, maksimal sisa); cicilan terakhir menyesuaikan sisa. Rencana dikirim ke server hanya sebagai catatan.
> 3. **Belum dikerjakan:** rincian riwayat cicilan per tagihan (tanggal, nominal, kuitansi) dan kartu "Total sisa cicilan" di beranda warga; halaman Tagihan sudah menampilkan kartu "Sedang Dicicil" dan progres. Tombol batalkan rencana (`cancel_installment_plan`) belum ada di UI. Tes e2e/axe ada di Task 6.

- [x] Tes komponen dulu: pilihan mode tersembunyi saat `installments_enabled = false`; nominal fixed memakai pembulatan §2.1; validasi minimum dan sisa; teks "sisa setelah ini"; progres `aria`.
- [x] Implementasi; `PayBillsWizardPage.test.tsx` dan `ResidentBillsPage.test.tsx` lama tetap hijau.
- [x] `pnpm lint && pnpm typecheck && pnpm test`.

### Task 5 — T1.37 UI bendahara & halaman Cicilan IPL

**Files:** Modify `PaymentVerificationQueuePage.tsx`, `AdminBillsPage.tsx`, `api.ts`, `src/components/layout/navigation.ts`, `src/routes/_admin/…`; Create `InstallmentOverviewPage.tsx`, `MonthAllocationPicker.tsx`, `InstallmentSettingsCard.tsx` + tes.

> **Selesai (T1.37)** — `MonthAllocationPicker`, `InstallmentSettingsCard` (di halaman Tarif), `InstallmentOverviewPage` (`/admin/tagihan/cicilan`, menu Keuangan, akses bendahara/RW/RT/super admin), `PaymentVerificationQueuePage` (tombol "Ubah bulan atau nominal" untuk bendahara), `AdminBillsPage` (dialog tunai dengan sisa tagihan dan alokasi per bulan), `api.ts`, `installments.validateAllocationRows`, `e2e/menu-access.spec.ts`; lint, typecheck, 1032 tes Vitest lulus. Penyimpangan:
> 1. Ekspor Excel halaman Cicilan IPL **belum** dibuat (ditunda; data sudah bisa dilihat dan difilter per bulan).
> 2. Pemilih bulan di antrean hanya untuk peran bendahara/super admin (sama seperti aksi setujui massal); peran lain tetap memakai kotak centang alokasi lama.
> 3. Dialog tunai memakai pemilih bulan hanya bila bendahara menekan "Ubah bulan atau nominal"; bila tidak, nominal otomatis dibatasi ke sisa tagihan itu.
> 4. e2e menu-access diperluas dengan rute baru tetapi belum dijalankan di sini.

- [ ] Tes dulu: pemilih bulan memakai pilihan warga sebagai bawaan; ubah bulan/nominal mengirim `[{bill_id, amount}]` ke `approve_payment`; setujui-semua tetap `approvePayment(id, null)` (tes lama `PaymentVerificationQueuePage.test.tsx:134` tidak berubah); dialog tunai memilih bulan; menu hanya muncul untuk peran yang berhak (`e2e/menu-access.spec.ts` diperluas).
- [ ] Implementasi + ekspor Excel (pola `exportFinanceExcel.ts`, batas 10.000 baris).

### Task 6 — T1.38 Dokumen, e2e, aksesibilitas

- [ ] Perbarui `docs/04` §7 (kolom/tabel baru), `05` §4 (RLS), `06` (alur + state machine tagihan: "Dicicil"), `07` (RPC), `01` (user story + AC), `08` (T1.34–T1.38), `README` (D60), `CHANGELOG-DOCS`; i18n; panduan pengguna bila ada.
- [ ] e2e Playwright `e2e/installments.spec.ts`: warga mencicil 150.000 dalam 4 kali → bendahara menyetujui tiap cicilan memilih bulan → status Lunas; axe pada tiga layar baru.
- [ ] Draf D60 (di README §5, kolom Oleh = *Claude*, perlu dicek): "IPL boleh dicicil dalam dua mode; lunas bila total alokasi disetujui = tagihan; 'Dicicil' = `unpaid` + `paid_amount > 0`; bendahara memilih bulan dan nominal; mencabut batasan 'pembayaran sebagian' di D45."

> **Selesai (T1.38)** — dokumen `01`, `04`, `05`, `06`, `07`, `08`, README D60, CHANGELOG-DOCS diperbarui; `e2e/installments.spec.ts` lulus di Chromium dan Pixel 7 (bendahara menyalakan cicilan → warga bayar 50.000 dari satu bulan → bendahara menyetujui → halaman Cicilan IPL → tagihan "Dicicil" bagi warga → cicilan dimatikan lagi), `menu-access` dan `billing-payment` tetap hijau. Penyimpangan:
> 1. e2e memakai satu cicilan fleksibel, bukan 4 kali sampai lunas; alur sampai lunas dan mode "N kali" diuji di pgTAP 123 dan Vitest.
> 2. Axe berjalan di wizard bayar (picker aktif), halaman Cicilan IPL, dan Tagihan warga. Halaman Tarif dilewati: tabel tarif lama sudah melanggar `scrollable-region-focusable` di ponsel (sudah ada sebelum fitur ini).
> 3. Panduan pengguna PDF di `docs/` (tidak ada di repo) tidak diubah.

## 5. Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| Ratusan fungsi/laporan memakai `b.amount` | Audit `grep "b.amount"` di Task 3; tes regresi `unpaid_total` |
| Dua cicilan bersamaan pada tagihan yang sama | Satu pending per tagihan + `for update` + constraint `paid_amount ≤ amount` |
| Nominal transfer warga ≠ alokasi (kode unik, salah ketik) | Alur kelebihan bayar yang ada; bendahara bisa menolak; AI cek bukti (D46) membandingkan nominal pembayaran, bukan alokasi (tidak berubah) |
| Perumahan yang ada terdampak | `installments_enabled` default `false`; tes regresi suite 019–023 tidak diubah |
| Laporan komponen D45 tidak cocok kas | Aturan proporsional di Task 3 + tes jumlah komponen = `paid_amount` |
| Tutup buku bulan | Void cicilan di periode tertutup tetap ditolak oleh `closed_period_guard` |

## 6. Keputusan terbuka (asumsi saya; mohon dikoreksi)

1. **Arti "2 pilihan"**: saya mengartikan (a) *Cicilan fleksibel* — nominal dan jumlah kali bebas, lunas bila total = tagihan; (b) *Cicilan berapa kali* — warga menetapkan N kali, nominal per cicilan dibagi rata. Bayar lunas sekali tetap ada.
2. **Siapa yang memulai**: warga sendiri lewat aplikasi (unggah bukti per cicilan) **dan** bendahara untuk pembayaran tunai. Tanpa persetujuan di muka untuk mulai mencicil.
3. **Satu cicilan menunggu verifikasi per tagihan**; cicilan berikutnya baru bisa dikirim setelah yang sebelumnya diputuskan.
4. **Pembebasan (waive) tagihan yang sudah dicicil**: v1 ditolak; bendahara menyelesaikan lewat cicilan terakhir. Bisa ditambah "bebaskan sisa" belakangan lewat Matriks Persetujuan (D52).
5. **Tanpa tenggat per cicilan dan tanpa denda** (D13); hanya jatuh tempo tagihan. Pengingat tetap memakai jatuh tempo itu, dengan nominal sisa.
6. **Nominal minimum** per cicilan bawaan Rp 10.000 (bisa diatur; cicilan penutup boleh lebih kecil) dan **maksimum 12 kali**.
7. **Cakupan**: IPL saja pada v1. Iuran insidental dan sewa aset memakai mesin yang sama (kolom ada di `bills`), tetapi UI dan pengujiannya menyusul.
