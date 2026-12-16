# Jadwal Terbit Tagihan IPL Otomatis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bendahara menentukan tanggal terbit tagihan IPL (1–28) dan dapat mematikan penerbitan otomatis; pada tanggal itu tagihan bulan berjalan terbit otomatis.

**Architecture:** Dua kolom baru di `estate_settings` (`ipl_issue_day`, `ipl_auto_issue`), validasi di `update_finance_settings`, logika per perumahan dipisah ke `private.run_auto_issue_for_estate(estate, today)` yang dipanggil `private.cron_generate_monthly_bills()` dengan tanggal lokal perumahan. Kartu "Jadwal terbit otomatis" di halaman Tarif & Penerbitan IPL.

**Tech Stack:** Postgres/Supabase (migration, pgTAP), React 19 + TS, TanStack Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-jadwal-terbit-ipl-design.md`

## Global Constraints

- Selalu bulan berjalan (diputuskan pengurus). Tanggal terbit 1–28. Bawaan `ipl_issue_day = 1`, `ipl_auto_issue = true` (perilaku perumahan yang ada tidak berubah).
- Bila `ipl_auto_issue`, `ipl_issue_day <= ipl_due_day`; dilanggar → `raise exception 'finance.issue_day_after_due_day' using errcode = 'P0001'`.
- Migration lama tidak diubah (`update_finance_settings` dan `cron_generate_monthly_bills` diganti lewat `create or replace` di migration baru `20261223010100_ipl_issue_schedule.sql`); jangan jalankan ke staging/produksi. Tes `100_ipl_issue_schedule.test.sql`.
- Fungsi baru `security definer`, `set search_path = ''`, `revoke ... from public, anon, authenticated` (privat); `update_finance_settings` tetap `grant execute to authenticated` dan `revoke from public, anon`.
- Jadwal cron (`5 17 * * *` UTC) tidak berubah; zona waktu perumahan tetap dipakai untuk tanggal lokal. Tidak ada pengejaran hari yang terlewat.
- UI bahasa Indonesia; kode dan commit bahasa Inggris, judul commit diawali `[jadwal-ipl]`. Setelah migration berubah: `pnpm gen:types`. Jangan commit kecuali diminta. Kerjakan di branch baru dari `origin/main` terbaru bila `feat/paginasi-server` belum ter-merge (cabang ini boleh dipakai bila pengguna meminta satu PR).
- DB lokal: `pnpm exec supabase start -x studio,imgproxy,vector,logflare,edge-runtime`, `pnpm exec supabase db reset`, `pnpm exec supabase test db`; hentikan hanya yang Anda mulai.

## Review Focus

1. Perumahan yang ada tetap menerbitkan tanggal 1 dan hanya sekali (bawaan kolom + `generate_monthly_bills` idempoten).
2. `update_finance_settings` tidak boleh merusak kunci lain (`ipl_due_day`, kas bawaan, ambang, kode unik, denda) saat patch tidak memuatnya; validasi memakai nilai akhir (patch di atas nilai sekarang), termasuk saat hanya jatuh tempo diubah.
3. Satu perumahan yang gagal menerbitkan tidak menghentikan perumahan lain; zona waktu tiap perumahan menentukan "hari ini".
4. Pratinjau di UI tidak menyesatkan di tanggal batas (hari ini = tanggal terbit, akhir bulan).

---

### Task 1: Kolom, validasi, dan penjadwal (database)

**Files:**
- Create: `supabase/migrations/20261223010100_ipl_issue_schedule.sql`, `supabase/tests/100_ipl_issue_schedule.test.sql`
- Modify: `src/lib/database.types.ts` (`pnpm gen:types`)

**Interfaces:**
- Produces:
  - `estate_settings.ipl_issue_day smallint not null default 1 check (ipl_issue_day between 1 and 28)`; `estate_settings.ipl_auto_issue boolean not null default true`.
  - `public.update_finance_settings(p_patch jsonb) returns void`: badan yang ada (salin dari `20261210002200_finance_settings.sql`) ditambah kunci `ipl_issue_day` (1–28 selain itu `common.invalid_input`) dan `ipl_auto_issue` (boolean); nilai akhir = patch di atas nilai sekarang; jika `ipl_auto_issue` akhir true dan `ipl_issue_day` akhir > `ipl_due_day` akhir → `finance.issue_day_after_due_day`. Kolom diperbarui dengan `coalesce` seperti kolom lain.
  - `private.run_auto_issue_for_estate(p_estate_id uuid, p_today date) returns integer`: 0 bila `ipl_auto_issue` mati atau `extract(day from p_today) <> ipl_issue_day`; selain itu `public.generate_monthly_bills(p_estate_id, date_trunc('month', p_today)::date)`.
  - `private.cron_generate_monthly_bills() returns integer`: badan yang ada (`20261216010300_cron_estate_isolation.sql` baris 72–110) dengan blok `if extract(day from v_local_today) = 1 then ... end if;` diganti `v_total := v_total + private.run_auto_issue_for_estate(v_est.id, v_local_today);`; pencatatan `job_runs`, penanganan galat per perumahan, dan hak eksekusi tetap sama.

- [ ] **Step 1: Tulis tes `100_ipl_issue_schedule.test.sql` (RED).** Pengguna seed: bendahara `11111111-1111-1111-1111-111111111106`, ketua_rw `…102`, super_admin `…101`; estate `00000000-0000-0000-0000-000000000001` (seed punya komponen IPL dan tarif; tagihan bulan itu belum ada: `delete`/periksa dulu bahwa `bills` kosong). Asersi:
  - kolom: `ipl_issue_day = 1`, `ipl_auto_issue = true` pada seed.
  - `update_finance_settings('{"ipl_issue_day": 25, "ipl_due_day": 28}')` oleh bendahara aal2 berhasil dan tersimpan; patch `{"unique_code_enabled": true}` tidak mengubah `ipl_issue_day`/`ipl_due_day`.
  - ditolak `common.invalid_input`: `ipl_issue_day` 0 dan 29; `ipl_auto_issue` non-boolean tidak perlu diuji.
  - ditolak `finance.issue_day_after_due_day`: patch `{"ipl_issue_day": 20}` saat jatuh tempo 10; patch `{"ipl_due_day": 5}` saat terbit tanggal 8 (nilai akhir dipakai); keduanya sekaligus `{"ipl_issue_day": 12, "ipl_due_day": 10}`.
  - diterima: `{"ipl_issue_day": 20, "ipl_auto_issue": false}` saat jatuh tempo 10 (otomatis mati → tidak divalidasi); lalu `{"ipl_auto_issue": true}` ditolak karena 20 > 10.
  - peran: ketua_rw → `finance.insufficient_permission`; bendahara aal1 → `auth.mfa_required`.
  - `private.run_auto_issue_for_estate(estate, '2031-03-25')` (postgres): dengan terbit tanggal 25 dan otomatis → > 0 dan terbentuk tagihan `period = '2031-03-01'`; pemanggilan kedua → 0; tanggal 24 → 0 (gunakan estate/periode lain agar tidak terhalang tagihan); otomatis mati → 0 walau tanggal cocok; tanggal 1 dengan `ipl_issue_day = 1` → menerbitkan periode itu.
  - perumahan lain tidak terpengaruh: estate kedua (buat `tests.create_user`/estate seperti tes lain) dengan terbit tanggal berbeda tidak menerbitkan pada tanggal estate pertama.
  - `private.cron_generate_monthly_bills()` memanggil per perumahan: atur `ipl_issue_day` ke hari lokal Jakarta saat ini (`extract(day from now() at time zone 'Asia/Jakarta')`, batasi 1–28; lewati asersi bila hari ini tanggal 29–31 dengan mengatur zona waktu perumahan uji ke tanggal yang cocok) lalu pastikan jumlah kembaliannya sama dengan jumlah tagihan yang terbit dan baris `job_runs` `generate_monthly_bills` berstatus `success`.
  - fungsi privat tidak dapat dipanggil `authenticated` (`has_function_privilege`).
- [ ] **Step 2: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db supabase/tests/000_helpers.sql supabase/tests/100_ipl_issue_schedule.test.sql`. Expected: GAGAL.
- [ ] **Step 3: Tulis migration** sesuai Interfaces.
- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` lalu `pnpm gen:types`. Expected: seluruh suite PASS (termasuk 017_finance_settings, 018, 023, 028).
- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261223010100_ipl_issue_schedule.sql supabase/tests/100_ipl_issue_schedule.test.sql src/lib/database.types.ts && git commit -m "[jadwal-ipl] schedule automatic IPL bill issue by day of month"`

---

### Task 2: Kartu jadwal terbit di halaman Tarif

**Files:**
- Create: `src/features/billing/issueSchedule.ts`, `src/features/billing/issueSchedule.test.ts`, `src/features/billing/IssueScheduleCard.tsx`, `src/features/billing/IssueScheduleCard.test.tsx`
- Modify: `src/features/billing/BillingRatesPage.tsx` (+ `BillingRatesPage.test.tsx`: tambahkan mock `@/features/finance/api`), `src/features/finance/api.ts` (tipe patch), `src/locales/id.json` (`finance.issue_day_after_due_day`)

**Interfaces:**
- Consumes: `getFinanceSettings(): Promise<EstateSettingsRow | null>`, `updateFinanceSettings(patch)` (finance api; patch bertambah `ipl_issue_day?: number; ipl_auto_issue?: boolean`).
- Produces di `issueSchedule.ts`:
  ```ts
  /** Next day (strictly after `today`) on which the automatic issue runs for this day of month. */
  export function nextIssueDate(today: Date, issueDay: number): Date;
  export function formatIssuePreview(input: { today: Date; issueDay: number; dueDay: number }): string;
  ```
  `nextIssueDate`: bila `issueDay > today.getDate()` → tanggal itu di bulan ini, selain itu tanggal itu di bulan berikutnya. `formatIssuePreview` → `"Tagihan {Bulan yyyy} terbit otomatis {d MMMM yyyy}, jatuh tempo {dueDay} {Bulan yyyy}."` (bulan = bulan tanggal terbit; `Intl.DateTimeFormat('id-ID')`).
- `IssueScheduleCard` (tanpa props): memuat `['finance','settings']`; sakelar "Terbitkan otomatis" (`aria-label`), `<select>` berlabel "Tanggal terbit" (1–28), pratinjau bila otomatis menyala (`formatIssuePreview` dengan `new Date()`), atau teks "Penerbitan otomatis mati. Terbitkan manual dengan tombol di bawah." bila mati; bila tanggal terbit > jatuh tempo dan otomatis menyala: pesan `Tanggal terbit tidak boleh melewati tanggal jatuh tempo (tanggal {dueDay}).` dan tombol "Simpan Jadwal" nonaktif; menyimpan memanggil `updateFinanceSettings({ ipl_issue_day, ipl_auto_issue })`, toast sukses "Jadwal terbit disimpan." lalu invalidate `['finance','settings']`; galat server lewat `toast.error(t(toAppError(err).messageKey, t('errors.unknown')))`.
- `finance.issue_day_after_due_day` (id.json): "Tanggal terbit otomatis tidak boleh melewati tanggal jatuh tempo. Ubah jadwal terbit di halaman Tarif IPL dulu." (tampil juga di Kas & Rekening bila jatuh tempo diturunkan terlalu rendah).
- `BillingRatesPage`: kartu "Terbitkan Tagihan Bulanan" menampilkan `<IssueScheduleCard />` menggantikan paragraf "Sistem otomatis menerbitkan tagihan setiap tanggal 1…"; paragraf tombol manual diperpendek: "Tombol ini menerbitkan sekarang bila perlu (aman dijalankan berulang / idempoten) dan otomatis memotong saldo deposit rumah."

- [ ] **Step 1: Tulis tes (RED).**
  - `issueSchedule.test.ts`: `nextIssueDate(new Date(2026,11,10), 25)` = 25 Des 2026; `(new Date(2026,11,25), 25)` = 25 Jan 2027 (hari-H dianggap sudah lewat); `(new Date(2026,11,31), 1)` = 1 Jan 2027; `(new Date(2026,0,31), 28)`... = 28 Feb? (hari 31 Jan, tanggal 28 → 28 Feb 2026); `formatIssuePreview({ today: new Date(2026,11,10), issueDay: 25, dueDay: 28 })` memuat "Tagihan Desember 2026", "25 Desember 2026" dan "jatuh tempo 28 Desember 2026".
  - `IssueScheduleCard.test.tsx` (mock `@/features/finance/api`, `sonner`; `vi.useFakeTimers().setSystemTime(new Date(2026, 11, 10))`; Radix tidak dipakai karena `<select>` asli): nilai awal dari server (`ipl_issue_day: 25`, `ipl_due_day: 28`, `ipl_auto_issue: true`) menampilkan pratinjau "Tagihan Desember 2026 terbit otomatis 25 Desember 2026, jatuh tempo 28 Desember 2026."; ubah tanggal ke 5 dan klik "Simpan Jadwal" → `updateFinanceSettings` dipanggil dengan `{ ipl_issue_day: 5, ipl_auto_issue: true }`; mematikan sakelar menampilkan "Penerbitan otomatis mati" dan menyimpan `{ ipl_issue_day: …, ipl_auto_issue: false }`; tanggal 20 dengan jatuh tempo 10 menampilkan pesan batas dan tombol simpan nonaktif; galat server `finance.issue_day_after_due_day` ditampilkan lewat `toast.error` dengan teksnya.
  - `BillingRatesPage.test.tsx`: tambahkan `vi.mock('@/features/finance/api', ...)` (getFinanceSettings mengembalikan `{ ipl_issue_day: 1, ipl_due_day: 10, ipl_auto_issue: true }`) dan satu asersi bahwa "Jadwal terbit otomatis" tampil.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/billing/issueSchedule.test.ts src/features/billing/IssueScheduleCard.test.tsx src/features/billing/BillingRatesPage.test.tsx`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan** `issueSchedule.ts`, `IssueScheduleCard.tsx`, perubahan `BillingRatesPage.tsx`, tipe patch di `finance/api.ts`, kunci locale.
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/billing src/features/finance && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing src/features/finance/api.ts src/locales/id.json && git commit -m "[jadwal-ipl] show and edit the automatic issue schedule"`

---

### Task 3: Dokumen dan verifikasi akhir

**Files:**
- Modify: `docs/README.md` (D48), `docs/01-prd.md` (BR12.2), `docs/04-database-schema.md` (kolom `estate_settings`), `docs/07-api-backend.md` (`update_finance_settings` dan cron `generate_monthly_bills`), `docs/CHANGELOG-DOCS.md`

- [ ] **Step 1:** Tulis D48 (satu baris tabel): penerbitan otomatis tagihan IPL mengikuti tanggal terbit per perumahan (1–28, selalu bulan berjalan, tidak boleh melewati jatuh tempo, dapat dimatikan, tidak mengejar hari terlewat); ubah BR12.2 ("tanggal 1" → "pada tanggal terbit yang diatur, bawaan tanggal 1"); kolom dan galat baru di skema dan API; entri changelog bertanggal 2026-12-23.
- [ ] **Step 2: Verifikasi akhir (jalankan semuanya, laporkan keluaran):** `pnpm lint && pnpm typecheck && pnpm test`; `pnpm exec supabase db reset && pnpm exec supabase test db`; `git status`. e2e tidak dapat dijalankan di sandbox ini; laporkan sebagai belum terverifikasi.
- [ ] **Step 3:** Hentikan Supabase lokal yang Anda mulai.
- [ ] **Step 4: Commit** (bila diminta): `git add docs && git commit -m "[jadwal-ipl] document the issue schedule"`

---

## Di luar rencana ini

- Menerbitkan untuk bulan berikutnya, pengejaran hari terlewat, dan perubahan jam penerbitan.
- `db push` dan deploy: dilakukan terpisah atas permintaan.
