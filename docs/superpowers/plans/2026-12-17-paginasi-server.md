# Paginasi Sisi Server dan Muat Lebih Banyak Notifikasi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Notifikasi memakai "Muat lebih banyak" (5 per muatan) dan enam daftar (rumah, warga, tagihan, transaksi kas, aset, vendor) mengambil satu halaman dari server dengan ukuran halaman yang dapat diubah, tanpa kartu statistik menyusut.

**Architecture:** Primitif bersama (`pagination.ts`, `usePageState`, `PaginationBar`) + fungsi API per daftar yang memakai `range` dan `count: 'exact'`. Pencarian gabungan (warga) dan jumlah uang (tagihan, kas, warga) lewat RPC `security invoker` agar RLS peran pemanggil tetap berlaku. Notifikasi memakai `useInfiniteQuery` dengan kursor `(created_at, id)`.

**Tech Stack:** React 19 + Vite + TS, TanStack Query (`keepPreviousData`, `useInfiniteQuery`), Supabase (PostgREST `range`, RPC, pgTAP), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-paginasi-server-design.md`

## Global Constraints

- Ukuran halaman: `PAGE_SIZES = [10, 25, 50, 100]`, bawaan `10`; notifikasi `5` per muatan, tanpa pilihan ukuran.
- Halaman mulai dari 1; `pageRange(page, pageSize)` mengembalikan `{ from: (page-1)*pageSize, to: page*pageSize - 1 }` (indeks `range` Supabase, inklusif).
- Pencarian diberi jeda 300 ms. Penyaring atau ukuran halaman berubah → kembali ke halaman 1. Halaman dijepit ke halaman terakhir bila total menyusut.
- Teks `ilike` di PostgREST lewat `likePattern()`; di RPC di-escape di SQL. Karakter `%`, `_`, `\` diperlakukan harfiah; `,`, `(`, `)` dibuang dari pola yang masuk ke filter `or`.
- Semua RPC baru: `language sql`, `stable`, `security invoker`, `set search_path = ''`; `revoke execute ... from public, anon`; `grant execute ... to authenticated`. `estate_id` tidak pernah diterima dari klien.
- Migration lama tidak diubah; migration baru `20261222010100_paginated_list_rpcs.sql`; tes `099_paginated_list_rpcs.test.sql`. Jangan jalankan ke staging/produksi (hanya DB lokal).
- UI bahasa Indonesia; teks komponen bersama lewat `src/locales/id.json` (grup baru `pagination`); ikon dari `@/components/icons`; kode dan commit bahasa Inggris, judul commit diawali `[paginasi]`.
- Uang `bigint`; data keuangan hanya dibaca. NIK/No. KK tidak ikut.
- Setelah migration berubah: `pnpm gen:types`. Jangan commit kecuali pengguna meminta. Pekerjaan dilakukan di branch baru dari `origin/main` terbaru (PR #11 sudah di-merge; jangan memakai `feat/komponen-tarif-ipl`).
- DB lokal: `pnpm exec supabase start -x studio,imgproxy,vector,logflare,edge-runtime`, `pnpm exec supabase db reset`, `pnpm exec supabase test db`; hentikan hanya yang Anda mulai.

## Review Focus

1. Kartu statistik harus tetap menunjukkan seluruh data yang cocok dengan penyaring, bukan hanya halaman tampil; periksa tiap halaman (T4–T9).
2. Tidak ada baris ganda atau hilang antar halaman: urutan harus stabil (kolom pengurut + `id` sebagai pemecah seri) (T3–T9).
3. Penyaring/ukuran berubah saat berada di halaman 5: harus kembali ke halaman 1 dan tidak menampilkan halaman kosong (T1, tiap halaman).
4. Kartu dan tombol yang bergantung pada seluruh daftar (tab "Rumah (n)", ekspor Excel, kode undangan, impor CSV) tidak boleh rusak karena daftar kini hanya satu halaman (T4, T5).
5. Hasil pencarian dengan `%`, `_`, `,`, `(`, `)` dan spasi tidak boleh menggagalkan kueri atau mencocokkan semua baris (T1, T3).

---

## File Structure

| File | Tanggung jawab |
|---|---|
| `src/lib/pagination.ts` (+test) | konstanta ukuran, `pageRange`, `totalPages`, `Paged<T>`, `likePattern` (T1) |
| `src/lib/useDebouncedValue.ts` (+test) | jeda 300 ms untuk pencarian (T1) |
| `src/components/common/usePageState.ts` (+test) | state halaman dan ukuran (T1) |
| `src/components/common/PaginationBar.tsx` (+test) | kontrol paginasi (T1) |
| `src/features/notifications/*` | muat lebih banyak (T2) |
| `supabase/migrations/20261222010100_paginated_list_rpcs.sql`, `supabase/tests/099_*.sql` | RPC daftar warga dan ringkasan (T3) |
| `src/features/structure/*`, `residents/*`, `billing/*`, `finance/*`, `assets/*`, `vendors/*` | fungsi API halaman dan halaman (T4–T9) |
| `docs/*` | D47, pola desain, API, changelog (T10) |

---

### Task 1: Primitif paginasi bersama

**Files:**
- Create: `src/lib/pagination.ts`, `src/lib/pagination.test.ts`, `src/lib/useDebouncedValue.ts`, `src/lib/useDebouncedValue.test.ts`, `src/components/common/usePageState.ts`, `src/components/common/usePageState.test.ts`, `src/components/common/PaginationBar.tsx`, `src/components/common/PaginationBar.test.tsx`
- Modify: `src/locales/id.json` (grup `pagination`)

**Interfaces:**
- Produces:
  ```ts
  // src/lib/pagination.ts
  export const PAGE_SIZES: readonly [10, 25, 50, 100];
  export const DEFAULT_PAGE_SIZE = 10;
  export interface Paged<T> { rows: T[]; total: number }
  export function pageRange(page: number, pageSize: number): { from: number; to: number };
  export function totalPages(total: number, pageSize: number): number;           // minimal 1
  export function likePattern(input: string): string | null;                     // null bila kosong setelah trim
  // src/lib/useDebouncedValue.ts
  export function useDebouncedValue<T>(value: T, delayMs?: number): T;           // bawaan 300
  // src/components/common/usePageState.ts
  export function usePageState(resetKey: string): { page: number; pageSize: number; setPage(p: number): void; setPageSize(s: number): void };
  // src/components/common/PaginationBar.tsx
  export function PaginationBar(props: { page: number; pageSize: number; total: number; onPageChange(p: number): void; onPageSizeChange(s: number): void; loading?: boolean }): JSX.Element | null;
  ```
- Aturan: `likePattern(' a_b%c,(d) ')` → `%a\_b\%c d%` (trim, escape `\` `%` `_`, ganti `,` `(` `)` dengan spasi lalu rapatkan spasi); `likePattern('   ')` → `null`. `usePageState` mengembalikan `page = 1` setiap `resetKey` atau `pageSize` berubah (reset via kunci, bukan efek yang menimbulkan render berantai). `PaginationBar` mengembalikan `null` bila `total === 0`; menampilkan "Menampilkan {a}–{b} dari {n}" di `aria-live="polite"`; tombol "Sebelumnya"/"Berikutnya" berlabel teks, nonaktif di ujung; nomor halaman dengan elipsis (maksimal 7 tombol: pertama, terakhir, halaman aktif ± 1); halaman aktif `aria-current="page"`; pilihan "Per halaman" berlabel (`<select>` asli dengan opsi `PAGE_SIZES`).

- [ ] **Step 1: Tulis tes (RED).**
  - `pagination.test.ts`: `pageRange(1,10)` = `{0,9}`, `pageRange(3,25)` = `{50,74}`; `totalPages(0,10)` = 1, `(95,10)` = 10, `(100,10)` = 10; `likePattern` kasus di atas ditambah `'C-12'` → `%C-12%`.
  - `useDebouncedValue.test.ts` (fake timers): nilai baru muncul setelah 300 ms, perubahan beruntun hanya menghasilkan nilai terakhir.
  - `usePageState.test.ts` (`renderHook`): `setPage(4)` lalu mengganti `resetKey` → `page` 1; `setPageSize(25)` → `page` 1 dan `pageSize` 25; bawaan `pageSize` 10.
  - `PaginationBar.test.tsx`: total 95, halaman 1, ukuran 10 → teks "Menampilkan 1–10 dari 95", "Sebelumnya" nonaktif, klik "Berikutnya" memanggil `onPageChange(2)`; halaman 10 → "Menampilkan 91–95 dari 95" dan "Berikutnya" nonaktif; halaman 5 menampilkan 1, 4, 5, 6, 10 dengan elipsis dan tombol 5 `aria-current="page"`; mengubah "Per halaman" ke 25 memanggil `onPageSizeChange(25)`; `total=0` merender kosong; `loading` menonaktifkan semua tombol.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/lib/pagination.test.ts src/lib/useDebouncedValue.test.ts src/components/common/usePageState.test.ts src/components/common/PaginationBar.test.tsx`. Expected: GAGAL (modul belum ada).
- [ ] **Step 3: Implementasikan** keempat modul dan teks `pagination.*` di `id.json` (ringkasan, sebelumnya, berikutnya, per halaman, halaman n).
- [ ] **Step 4: Jalankan** tes yang sama, lalu `pnpm lint && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/lib src/components/common src/locales/id.json && git commit -m "[paginasi] add shared pagination primitives"`

---

### Task 2: Notifikasi: muat lebih banyak (5 per muatan)

**Files:**
- Modify: `src/features/notifications/api.ts`, `src/features/notifications/useNotifications.ts`, `src/features/notifications/NotificationsPage.tsx`, `src/features/notifications/NotificationsPage.test.tsx`

**Interfaces:**
- Consumes: tidak ada dari task lain.
- Produces:
  ```ts
  export const NOTIFICATION_PAGE_SIZE = 5;
  export interface NotificationCursor { created_at: string; id: string }
  export interface NotificationPage { rows: NotificationRow[]; next: NotificationCursor | null }
  export async function listNotifications(unreadOnly: boolean, cursor: NotificationCursor | null): Promise<NotificationPage>;
  // useNotifications.ts
  export function useNotificationsList(unreadOnly?: boolean): UseInfiniteQueryResult<InfiniteData<NotificationPage>>;
  ```
- Aturan: ambil `NOTIFICATION_PAGE_SIZE + 1` baris urut `created_at desc, id desc`; bila ada baris ke-6, `next` = kursor baris ke-5 dan baris ke-6 dibuang. Kursor: `.or('created_at.lt.<c>,and(created_at.eq.<c>,id.lt.<i>)')`. Kunci kueri tetap `NOTIFICATION_KEYS.list(unreadOnly)`. Halaman: daftar = `pages.flatMap(rows)`, `unreadCount` dihitung dari baris termuat (untuk tombol "tandai semua dibaca" gunakan `useUnreadNotificationsCount` yang sudah ada, bukan baris termuat); tombol "Muat lebih banyak" muncul bila `hasNextPage`, berlabel tetap saat memuat (`loading`). Perubahan tab mengganti kunci (daftar terpisah).

- [ ] **Step 1: Tulis tes (RED)** di `NotificationsPage.test.tsx` (mock `./api` atau Supabase seperti berkas tes yang ada): 12 notifikasi tersedia → awalnya 5 tampil dan tombol "Muat lebih banyak" ada; klik → 10 tampil; klik lagi → 12 tampil dan tombol hilang; `listNotifications` dipanggil berurutan dengan kursor baris ke-5 lalu ke-10; tab "Belum dibaca" memanggil dengan `unreadOnly=true` dan kursor `null` dan memiliki daftarnya sendiri; "Tandai semua dibaca" tetap aktif bila hitungan belum dibaca dari server > 0 walau belum ada baris belum-dibaca termuat; keadaan kosong tetap tampil bila 0 baris.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/notifications`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan** `api.ts`, `useNotifications.ts` (`useInfiniteQuery`, `initialPageParam: null`, `getNextPageParam: (p) => p.next`), dan halaman; hapus `.limit(100)`.
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/notifications src/components/layout && pnpm typecheck && pnpm lint`. Expected: PASS. Cari pemakai lain `listNotifications`/`useNotificationsList` (`grep -rn`) dan sesuaikan.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/notifications && git commit -m "[paginasi] load notifications five at a time"`

---

### Task 3: RPC daftar warga dan ringkasan (database)

**Files:**
- Create: `supabase/migrations/20261222010100_paginated_list_rpcs.sql`, `supabase/tests/099_paginated_list_rpcs.test.sql`

**Interfaces:**
- Produces (semua `security invoker`, lihat Global Constraints):
  - `public.list_resident_directory(p_rt_id uuid default null, p_status text default null, p_search text default null, p_limit integer default 10, p_offset integer default 0) returns table (resident_id uuid, household_id uuid, rt_id uuid, rt_number smallint, unit_label text, occupancy text, household_status text, full_name text, relationship text, gender text, residency_status text, phone text, occupation text, total_count bigint)`. Sumber: `public.residents r join public.households h on h.id = r.household_id left join public.units u on u.id = h.unit_id left join public.rts t on t.id = r.rt_id` (gunakan nama kolom persis seperti kueri `listResidentDirectory` di `ResidentDirectoryPage.tsx`: `households!residents_household_id_fkey(status, occupancy, units(label), rts(number))`); `r.is_active`; penyaring RT = `r.rt_id = p_rt_id`; status = `h.status::text = p_status`; pencarian = `r.full_name ilike pola or u.label ilike pola` dengan `pola = '%' || replace(replace(replace(trim(p_search), '\', '\\'), '%', '\%'), '_', '\_') || '%'` (tanpa pencarian bila kosong); `total_count` = `count(*) over ()`; urut `r.full_name, r.id`; `limit least(greatest(p_limit,1),500) offset greatest(p_offset,0)`. `unit_label` kosong → `'-'`, `rt_number` null → 0, `occupancy` null → `'other'`, `household_status` null → `'pending_verification'` (sama dengan pemetaan klien lama).
  - `public.get_resident_directory_summary() returns jsonb`: `{ "residents": n, "households": n, "verified": n, "pending": n }` dengan definisi lama: `residents` = jumlah `residents.is_active`, `households` = jumlah KK berbeda di antara mereka, `verified`/`pending` = jumlah KK berbeda berstatus `verified`/`pending_verification`.
  - `public.get_bill_summary(p_period date default null, p_status text default null) returns jsonb`: `{ "total": n, "paid": n, "unpaid_amount": bigint, "pending": n }` atas `public.bills` dengan `(p_period is null or period = p_period) and (p_status is null or status::text = p_status)`; `paid` = status `paid`; `unpaid_amount` = jumlah `amount` status `unpaid`; `pending` = status `pending_verification` atau `waiver_pending`.
  - `public.get_cash_tx_summary(p_account uuid default null, p_status text default null) returns jsonb`: `{ "in_total": bigint, "out_total": bigint, "pending_count": n }` atas `public.cash_transactions` dengan `(p_account is null or cash_account_id = p_account) and (p_status is null or status::text = p_status)`; `in_total`/`out_total` = jumlah `amount` status `posted` arah `in`/`out`; `pending_count` = status `pending_approval`.

- [ ] **Step 1: Tulis tes `099_paginated_list_rpcs.test.sql` (RED).** Pengguna seed: super_admin `11111111-1111-1111-1111-111111111101`, ketua_rt1 `…103`, bendahara `…106`, warga C-12 `…111`; `tests.authenticate_as(user, 'aal2')`. Asersi (relatif terhadap data seed, jangan mengeraskan jumlah selain yang diciptakan tes):
  - **Warga (sebagai ketua_rw `…102`)**: `total_count` pada baris pertama = `(select count(*) from public.residents where is_active)` yang terlihat; halaman 1 + 2 + … berukuran 10 menyusun daftar yang sama dengan satu panggilan `p_limit 500` (tanpa baris ganda/hilang: bandingkan `array_agg(resident_id order by ...)`); urutan = `full_name, id`; penyaring `p_status` mengurangi hasil ke KK berstatus itu; `p_search` dengan sebagian nama menemukan warga itu; `p_search => '%'` tidak mencocokkan semua baris (karakter harfiah); `p_search => 'C-1'` mencocokkan label rumah; `p_rt_id` membatasi ke RT itu; `p_limit => 0` diperlakukan 1; `p_limit => 9999` diperlakukan 500.
  - Ketua RT 1 hanya melihat warga RT-nya (jumlah ≤ total ketua_rw dan semua `rt_id` = RT 1); warga biasa mendapat 0 baris; pengguna estate lain (buat estate `99000000-0000-4000-8000-000000000001` + `tests.create_user(..., array['ketua_rw'])`) mendapat 0 baris.
  - **Ringkasan warga**: `residents` = jumlah baris `residents.is_active` yang terlihat; `verified + pending ≤ households`.
  - **Tagihan**: sisipkan sebagai postgres tiga tagihan IPL (`unpaid` 150000, `paid` 150000, `pending_verification` 150000) untuk satu unit pada periode `2031-01-01` (pola `insert into public.bills (id, estate_id, unit_id, bill_type, period, amount, due_date, status)` seperti `023_billing_exceptions_levies.test.sql`); `get_bill_summary('2031-01-01', null)` sebagai bendahara = `{total 3, paid 1, unpaid_amount 150000, pending 1}`; dengan `p_status => 'paid'` = `{total 1, paid 1, unpaid_amount 0, pending 0}`; warga C-12 (hanya melihat tagihannya) mendapat angka dari tagihan yang terlihat olehnya saja; estate lain mendapat 0.
  - **Kas**: sisipkan transaksi (`cash_transactions`: kolom seperti `016_finance_rls.test.sql`) `posted in 100000`, `posted out 40000`, `pending_approval out 5000`; `get_cash_tx_summary(null, null)` mengandung selisih tepat terhadap nilai sebelum penyisipan (`in_total +100000`, `out_total +40000`, `pending_count +1`); `p_status => 'posted'` tidak menghitung `pending_count` dari transaksi pending; `p_account` membatasi ke rekening itu; warga biasa mendapat `{0,0,0}`.
  - `has_function_privilege('anon', ...)` false untuk keempat fungsi dan `authenticated` true.
- [ ] **Step 2: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db supabase/tests/000_helpers.sql supabase/tests/099_paginated_list_rpcs.test.sql`. Expected: GAGAL (fungsi belum ada).
- [ ] **Step 3: Tulis migration** sesuai Interfaces.
- [ ] **Step 4: Jalankan** `pnpm exec supabase db reset && pnpm exec supabase test db` lalu `pnpm gen:types`. Expected: seluruh suite PASS dan tipe memuat empat fungsi baru.
- [ ] **Step 5: Commit** (bila diminta): `git add supabase/migrations/20261222010100_paginated_list_rpcs.sql supabase/tests/099_paginated_list_rpcs.test.sql src/lib/database.types.ts && git commit -m "[paginasi] add resident directory page and summary RPCs"`

---

### Task 4: Daftar rumah (Struktur & Rumah)

**Files:**
- Modify: `src/features/structure/api.ts`, `src/features/structure/StructurePage.tsx`, tes yang ada untuk berkas itu bila ada (`ls src/features/structure/*.test.*`); tambah `src/features/structure/StructurePage.units.test.tsx`

**Interfaces:**
- Consumes: `Paged`, `pageRange`, `likePattern`, `usePageState`, `PaginationBar`, `useDebouncedValue` (T1).
- Produces di `api.ts`:
  ```ts
  export async function listUnitsPage(input: { rtId?: string; search?: string; page: number; pageSize: number }): Promise<Paged<UnitRow>>;
  export async function getUnitCounts(): Promise<{ total: number; billable: number }>;
  ```
  `listUnitsPage`: `.from('units').select('*', { count: 'exact' })`, `.eq('rt_id', rtId)` bila ada, `.ilike('label', pola)` bila `likePattern(search)` tidak null, `.order('label').order('id')`, `.range(from, to)`. `getUnitCounts`: dua kueri `select('id', { count: 'exact', head: true })` (semua; dan `.eq('is_billable', true)`). `listUnits()` tetap ada untuk pemakai lain (`ComponentExemptionsPage`).
- Halaman: kunci kueri `['structure','units','page', { rtId, search, page, pageSize }]` dan `['structure','units','counts']` (awalan `['structure']` sudah di-invalidate `invalidateAll`); `placeholderData: keepPreviousData`; kartu "Total rumah" dan "Rumah ditagih IPL" dan label tab "Rumah ({total})" dari `getUnitCounts`; `PaginationBar` di bawah tabel "Daftar rumah"; pencarian memakai `useDebouncedValue(search)`; reset halaman lewat `usePageState(`${rtFilter}|${debouncedSearch}`)`. **Periksa semua pemakaian array `units` lain di `StructurePage.tsx`** (`grep -n "units" src/features/structure/StructurePage.tsx`): yang hanya butuh hitungan memakai `getUnitCounts`; yang butuh seluruh data (mis. impor CSV, daftar blok per rumah) tetap memakai kueri `listUnits` terpisah yang dimuat hanya saat dibutuhkan.

- [ ] **Step 1: Tulis tes (RED)** `StructurePage.units.test.tsx` (mock `./api`; pola tes halaman lain): halaman memanggil `listUnitsPage({ page: 1, pageSize: 10, ... })` dan menampilkan 10 baris dari `total 25`; ringkasan "Menampilkan 1–10 dari 25"; klik "Berikutnya" memanggil dengan `page: 2`; mengubah "Per halaman" ke 25 memanggil dengan `pageSize: 25, page: 1`; mengetik pencarian memanggil (setelah jeda, fake timers) dengan `search` dan `page: 1`; memilih RT memanggil dengan `rtId` dan `page: 1`; kartu "Total rumah" menampilkan `getUnitCounts().total` (mis. 25) walau hanya 10 baris termuat; berada di halaman 3 lalu mengganti RT → kembali ke halaman 1.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/structure`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan** API dan halaman.
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/structure src/features/billing/ComponentExemptionsPage.test.tsx && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/structure && git commit -m "[paginasi] paginate the house list on the server"`

---

### Task 5: Daftar warga + ekspor Excel

**Files:**
- Modify: `src/features/residents/ResidentDirectoryPage.tsx`; tes baru `src/features/residents/ResidentDirectoryPage.test.tsx`; `src/features/residents/exportResidentsExcel.ts` tidak berubah.
- Create: `src/features/residents/directoryApi.ts` (memindahkan `DirectoryResidentRow` dan fungsi pengambilan keluar dari komponen halaman; ekspor ulang tipe dari halaman bila ada pengimpor lain: `grep -rn "DirectoryResidentRow" src`)

**Interfaces:**
- Consumes: RPC T3, `listRts` dari `@/features/structure/api`, primitif T1.
- Produces di `directoryApi.ts`:
  ```ts
  export interface DirectoryFilters { rtId?: string; status?: string; search?: string }
  export interface DirectorySummary { residents: number; households: number; verified: number; pending: number }
  export async function listResidentDirectoryPage(f: DirectoryFilters, page: number, pageSize: number): Promise<Paged<DirectoryResidentRow>>;
  export async function getResidentDirectorySummary(): Promise<DirectorySummary>;
  export const EXPORT_CHUNK = 500; export const EXPORT_MAX_CHUNKS = 20;
  export async function listAllResidentDirectory(f: DirectoryFilters): Promise<{ rows: DirectoryResidentRow[]; truncated: boolean }>;
  ```
  `listResidentDirectoryPage` memanggil `rpc('list_resident_directory', { p_rt_id, p_status, p_search, p_limit: pageSize, p_offset: from })`; `total` = `total_count` baris pertama (0 bila kosong). `listAllResidentDirectory` mengulang panggilan 500 baris sampai habis atau 20 kali (`truncated = true` bila masih ada sisa).
- Halaman: tabel ketahui `@tanstack/react-table` tetap dipakai, **hapus virtualizer** (data kini satu halaman); filter RT memakai daftar `listRts()` (value = `rt.id`, label `RT 03`); tombol "Ekspor Excel ({total})" memanggil `listAllResidentDirectory` (loading pada tombol), memanggil `downloadResidentsExcel`, dan menampilkan `toast.warning`-setara (`toast.error` bila perlu) "Hasil terpotong di 10.000 baris. Persempit penyaring." bila `truncated`; kartu dari `getResidentDirectorySummary`; `DataPanel count` = `${total}`.

- [ ] **Step 1: Tulis tes (RED)** `ResidentDirectoryPage.test.tsx` (mock `./directoryApi`, `@/features/structure/api` `listRts`, `./exportResidentsExcel`, `@/features/auth/useAuth` dengan peran `ketua_rw`): memuat halaman 1 ukuran 10 dan menampilkan baris + "Menampilkan 1–10 dari 37"; pindah halaman, ubah ukuran, pencarian (jeda), filter RT dan status memanggil fungsi dengan argumen yang benar dan kembali ke halaman 1; kartu menampilkan angka ringkasan server; "Ekspor Excel (37)" memanggil `listAllResidentDirectory` dengan penyaring aktif lalu `downloadResidentsExcel` dengan semua baris hasilnya (bukan hanya halaman); bila `truncated` tampil pesan pemotongan; peran tanpa hak ekspor (mis. `bendahara`... gunakan peran yang tidak ada di `canExport`) tidak melihat tombol; keadaan kosong tampil bila `total 0`.
  - Tambahan di `directoryApi.test.ts` (mock `@/lib/supabase` `rpc`): `listResidentDirectoryPage` mengirim `p_offset = (page-1)*pageSize`; `listAllResidentDirectory` berhenti saat satu panggilan mengembalikan kurang dari 500 baris, dan mengembalikan `truncated: true` setelah 20 panggilan penuh.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/residents`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan** `directoryApi.ts` dan halaman.
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/residents && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/residents && git commit -m "[paginasi] paginate the resident directory on the server"`

---

### Task 6: Daftar tagihan (admin)

**Files:**
- Modify: `src/features/billing/api.ts`, `src/features/billing/AdminBillsPage.tsx`; tes baru `src/features/billing/AdminBillsPage.test.tsx`

**Interfaces:**
- Consumes: `get_bill_summary` (T3), primitif T1, `useBillItems` (ada).
- Produces di `api.ts`:
  ```ts
  export async function listAdminBillsPage(f: { status?: BillStatus | 'all'; period?: string; search?: string }, page: number, pageSize: number): Promise<Paged<AdminBillItem>>;
  export interface BillSummary { total: number; paid: number; unpaid_amount: number; pending: number }
  export async function getBillSummary(f: { status?: BillStatus | 'all'; period?: string }): Promise<BillSummary>;
  ```
  `listAdminBillsPage`: kueri `listAdminBills` yang ada (join `units!inner(label)`, `rts!inner(number)`) + `{ count: 'exact' }`, urut `period desc nulls last, due_date desc, id desc`, `.range`, `.ilike('units.label', pola)` bila `likePattern(search)`; `getBillSummary` memanggil RPC dengan `p_period`, `p_status` (null untuk `all`). Hapus `listAdminBills` bila tidak ada pemakai lain (`grep -rn listAdminBills src`), termasuk batas `.limit(300)`.
- Halaman: pencarian rumah kini ke server (jeda 300 ms); `useBillItems` menerima id halaman tampil saja; kartu dari `getBillSummary`; `PaginationBar` di bawah tabel; reset halaman oleh `usePageState(`${statusFilter}|${periodMonth}|${debouncedSearch}`)`; setelah aksi (catat tunai, bebaskan, batalkan, setujui) invalidate kunci `['billing']` yang ada sehingga halaman dan kartu ikut segar.

- [ ] **Step 1: Tulis tes (RED)** `AdminBillsPage.test.tsx` (mock `./api`, `@/features/auth/useAuth`, `@/features/finance/api`): memuat halaman 1/10 dan tampil "Menampilkan 1–10 dari 42"; pindah halaman dan ubah ukuran; mengganti filter status atau bulan, atau mengetik pencarian → kembali ke halaman 1 dan `listAdminBillsPage` dipanggil dengan filter itu; kartu menampilkan angka `getBillSummary` (mis. total 42) bukan jumlah baris halaman; `getBillSummary` dipanggil dengan filter status/bulan tanpa pencarian; `useBillItems` hanya memuat id halaman tampil (`listBillItems` dipanggil dengan ≤ 10 id).
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/billing/AdminBillsPage.test.tsx`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan** API dan halaman.
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/billing && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/billing && git commit -m "[paginasi] paginate the bills list on the server"`

---

### Task 7: Transaksi kas

**Files:**
- Modify: `src/features/finance/api.ts`, `src/features/finance/CashTransactionsPage.tsx`, `src/features/finance/CashTransactionsPage.test.tsx` (ada: sesuaikan mock)

**Interfaces:**
- Consumes: `get_cash_tx_summary` (T3), primitif T1.
- Produces di `api.ts`:
  ```ts
  export async function listCashTransactionsPage(f: { cashAccountId?: string; status?: string }, page: number, pageSize: number): Promise<Paged<CashTransactionItem>>;
  export interface CashTxSummary { in_total: number; out_total: number; pending_count: number }
  export async function getCashTxSummary(f: { cashAccountId?: string; status?: string }): Promise<CashTxSummary>;
  ```
  `listCashTransactionsPage`: kueri `listCashTransactions` yang ada + `{ count: 'exact' }`, urut `trx_date desc, created_at desc, id desc`, `.range`; `'all'` = tanpa penyaring. `getCashTxSummary`: RPC `get_cash_tx_summary` (`'all'` → null). Hapus `listCashTransactions` dan batas `.limit(200)` bila tidak ada pemakai lain (`grep -rn listCashTransactions src`).
- Halaman: kartu "Pemasukan/Pengeluaran tercatat" dan "Menunggu persetujuan RW" dari ringkasan server (tampil bila `total > 0`); `PaginationBar`; reset halaman oleh `usePageState(`${accFilter}|${statusFilter}`)`; setelah catat, setujui, tolak, transfer: invalidate `['finance']` yang sudah ada.

- [ ] **Step 1: Tulis tes (RED)** di `CashTransactionsPage.test.tsx`: halaman memanggil `listCashTransactionsPage(..., 1, 10)`; "Menampilkan 1–10 dari 23"; filter akun/status → halaman 1 dan argumen filter benar; kartu = `getCashTxSummary` (mis. masuk Rp 500.000) walau halaman hanya memuat sebagian; pindah halaman dan ubah ukuran.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/finance/CashTransactionsPage.test.tsx`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan.**
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/finance && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/finance && git commit -m "[paginasi] paginate cash transactions on the server"`

---

### Task 8: Aset (admin)

**Files:**
- Modify: `src/features/assets/api.ts`, `src/features/assets/AdminAssetsPage.tsx`; tes baru `src/features/assets/AdminAssetsPage.test.tsx` (periksa `ls src/features/assets/*.test.*` dulu)

**Interfaces:**
- Consumes: primitif T1.
- Produces di `api.ts`:
  ```ts
  export async function listAssetsPage(estateId: string, page: number, pageSize: number): Promise<Paged<Asset>>;   // admin: semua aset, urut name, id
  export interface AssetCounts { total: number; active: number; borrowable: number; attention: number }
  export async function getAssetCounts(estateId: string): Promise<AssetCounts>;  // total semua; active (is_active); borrowable (is_borrowable); attention (condition in damaged,lost): empat hitungan head
  ```
  `listAssets(estateId, catalogue)` tetap untuk katalog warga. (Tipe `Asset` sudah ada di `api.ts` atau `AssetPresentation`; gunakan yang sama dengan `listAssets`.)
- Halaman: empat kartu dari `getAssetCounts`; daftar kartu aset hanya halaman tampil; `PaginationBar`; kunci kueri memuat `page`/`pageSize`; `queryClient.invalidateQueries({ queryKey: ['assets', estateId] })` yang sudah ada tetap menyegarkan keduanya (kunci diawali `['assets', estateId, ...]`).

- [ ] **Step 1: Tulis tes (RED):** halaman memanggil `listAssetsPage(estateId, 1, 10)`; "Menampilkan 1–10 dari 14"; kartu "Total" menampilkan 14 dan "Perlu perhatian" = `attention` dari `getAssetCounts`; pindah halaman dan ubah ukuran; keadaan kosong bila `total 0`.
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/assets`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan.**
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/assets && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/assets && git commit -m "[paginasi] paginate the admin asset list on the server"`

---

### Task 9: Vendor

**Files:**
- Modify: `src/features/vendors/api.ts`, `src/features/vendors/AdminVendorsPage.tsx`; tes baru `src/features/vendors/AdminVendorsPage.test.tsx`

**Interfaces:**
- Consumes: primitif T1.
- Produces di `api.ts`:
  ```ts
  export async function listVendorsPage(estateId: string, f: { search?: string; category?: string; status?: string }, page: number, pageSize: number): Promise<Paged<Vendor>>;
  export interface VendorCounts { total: number; active: number; inactive: number; blocked: number }
  export async function getVendorCounts(estateId: string): Promise<VendorCounts>;
  ```
  `listVendorsPage`: `.eq('estate_id')`, `.eq('category')`/`.eq('status')` bila ada, pencarian `.or(`name.ilike.${p},contact_name.ilike.${p}`)` dengan `p = likePattern(search)`, urut `name, id`, `.range`, `{ count: 'exact' }`. `getVendorCounts`: empat hitungan head (kartu menunjukkan seluruh vendor, bukan hasil penyaring, seperti sekarang). `listVendors` tetap bila dipakai halaman lain (`grep -rn "listVendors(" src`).
- Halaman: penyaring kategori, status, pencarian ke server; reset halaman oleh `usePageState(`${category}|${status}|${debouncedSearch}`)`; `PaginationBar`.

- [ ] **Step 1: Tulis tes (RED):** memanggil `listVendorsPage(estateId, {search:'',category:'',status:''}, 1, 10)` (nilai kosong tidak dikirim sebagai filter); kartu dari `getVendorCounts` (mis. total 31, aktif 20); mengetik pencarian (jeda) → `search` terkirim dan halaman 1; memilih kategori/status → halaman 1; pindah halaman dan ubah ukuran; "Menampilkan 1–10 dari 31".
- [ ] **Step 2: Jalankan** `pnpm exec vitest run src/features/vendors`. Expected: GAGAL.
- [ ] **Step 3: Implementasikan.**
- [ ] **Step 4: Jalankan** `pnpm exec vitest run src/features/vendors && pnpm typecheck && pnpm lint`. Expected: PASS.
- [ ] **Step 5: Commit** (bila diminta): `git add src/features/vendors && git commit -m "[paginasi] paginate the vendor list on the server"`

---

### Task 10: Dokumen dan verifikasi akhir

**Files:**
- Modify: `docs/README.md` (D47), `docs/03-design-system.md` (pola paginasi dan muat lebih banyak), `docs/07-api-backend.md` (RPC baru), `docs/CHANGELOG-DOCS.md`

- [ ] **Step 1:** Tulis D47 (satu baris tabel, format D44–D46): daftar tabel besar diambil per halaman dari server (10 bawaan; 10/25/50/100), notifikasi 5 per muatan dengan kursor, kartu statistik dari server, RPC `security invoker`; alasan: halaman ringan di HP dan daftar tidak terpotong diam-diam.
- [ ] **Step 2: Verifikasi akhir (jalankan semuanya, laporkan keluaran):** `pnpm lint && pnpm typecheck && pnpm test`; `pnpm exec supabase db reset && pnpm exec supabase test db`; `git status`. e2e tidak dapat dijalankan di sandbox ini (gagal identik pada `main`); laporkan sebagai belum terverifikasi.
- [ ] **Step 3:** Hentikan Supabase lokal yang Anda mulai (`pnpm exec supabase stop`).
- [ ] **Step 4: Commit** (bila diminta): `git add docs && git commit -m "[paginasi] document server-side pagination"`

---

## Di luar rencana ini

- Daftar kecil dan daftar yang sudah memuat bertahap; pengurutan per kolom; halaman di URL.
- Menerapkan `db push` atau deploy: dilakukan terpisah atas permintaan.
- Jadwal terbit tagihan IPL otomatis: pekerjaan berikutnya, setelah paginasi.
