# Fase 0 — Fondasi: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyiapkan fondasi Warga KIR: repo React + TanStack yang teruji, design system "Asri" yang aksesibel, Supabase lokal dengan tabel inti + RLS + klaim JWT, autentikasi + MFA, PWA, dan CI — sehingga Fase 1 tinggal menambah modul.

**Architecture:** Satu SPA Vite + React 19 + TanStack Router (file-based) / Query, bicara langsung ke Supabase yang dilindungi RLS. Klaim peran & cakupan dimasukkan ke JWT oleh Custom Access Token Hook dan dibaca oleh helper SQL di schema `private` dan helper TypeScript di `src/lib/permissions.ts`. UI memakai shadcn/ui (Radix) dengan token CSS di `src/styles/tokens.css`.

**Tech Stack:** pnpm, Vite ≥ 6, React ≥ 19, TypeScript ≥ 5.6 strict, TanStack Router/Query/Form, Tailwind v4, shadcn/ui, lucide-react, date-fns + date-fns-tz, i18next, sonner, vite-plugin-pwa, Supabase CLI (Postgres 15+, pgTAP), Vitest, Testing Library, MSW, Playwright + @axe-core/playwright, GitHub Actions.

**Spec:** `docs/README.md`, `docs/01-prd.md` … `docs/08-roadmap-tasks.md` (Fase 0 = `08` §3, T0.01–T0.15). Executor wajib membaca `docs/README.md` §3 (aturan AI Agent) sebelum mulai.

## Global Constraints

- Aturan wajib `docs/README.md` §3 berlaku seluruhnya (RLS semua tabel, `estate_id` di setiap tabel domain, tanpa `service_role` di frontend, uang `bigint`, waktu `timestamptz` tampil `Asia/Jakarta`, UI bahasa Indonesia via i18n, kode/commit bahasa Inggris).
- TypeScript: `strict: true`, `noUncheckedIndexedAccess: true`.
- Paket hanya dari `docs/02-arsitektur.md` §3; versi stabil terbaru saat instalasi.
- Struktur folder persis `docs/02-arsitektur.md` §4; peta rute `02` §5.
- Warna hanya token `docs/03-design-system.md` §2 (tidak ada hex langsung di komponen). Target sentuh ≥ 44px; teks dasar 16px; `<html lang="id">`.
- Migration Supabase: satu file per langkah logis di `supabase/migrations/`, tidak pernah diedit setelah commit. Migration pertama me-*revoke* grant default (`04` §1 "Grant default").
- Setiap migration yang membuat tabel menyertakan test pgTAP di `supabase/tests/`.
- Kredensial di `supabase/seed.sql` hanya untuk lokal (domain `@kir2.test`, password `Password123!`); tidak pernah dipakai di staging/produksi.
- Pesan commit berbahasa Inggris, gaya Conventional Commits, diakhiri baris `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Pergantian hari WIB vs UTC** — `2026-11-30T18:00:00Z` harus tampil `1 Des 2026`, bukan `30 Nov 2026`. Test di Task 2.
2. **Pengguna baru tanpa `estate_id`** membuka `/` — harus diarahkan ke `/daftar/kode`, bukan layar kosong/error. Test di Task 5.
3. **KK masih `pending_verification`** — pengguna belum boleh mendapat peran `warga` maupun `occupied_unit_ids` di klaim. Test pgTAP di Task 7.
4. **Peran dicabut (`revoked_at` terisi)** — tidak boleh muncul di klaim, dan `profiles.claims_version` naik. Test pgTAP di Task 7.
5. **Lebar 320px + Mode Teks Besar 125%** — shell warga & admin tanpa scroll horizontal dan bottom nav tidak menutupi elemen yang difokus. Test E2E di Task 10.

---

## Peta File

| File | Tanggung jawab |
|---|---|
| `package.json`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `playwright.config.ts` | tooling |
| `AGENTS.md` | ringkasan `docs/README.md` §3 untuk agent |
| `src/main.tsx`, `src/app/providers.tsx`, `src/app/queryClient.ts`, `src/app/router.ts` | bootstrap |
| `src/routes/**` | rute file-based (layout `_warga`, `_admin`, `_security`, publik) |
| `src/lib/format.ts` | format rupiah/tanggal/periode |
| `src/lib/errors.ts` | `AppError`, `toAppError` |
| `src/lib/supabase.ts`, `src/lib/database.types.ts` (generated) | client Supabase |
| `src/lib/permissions.ts` | `AppClaims`, `decodeClaims`, `hasRole`, `isBoard` |
| `src/features/auth/**` | sesi, guard, form auth, MFA |
| `src/locales/id.json`, `src/app/i18n.ts` | i18n |
| `src/styles/tokens.css`, `src/styles/globals.css` | token & dasar |
| `src/components/ui/*` | komponen shadcn yang disesuaikan |
| `src/components/layout/*` | AppShell, BottomNav, Sidebar, PageHeader, SkipLink |
| `src/components/common/*` | StatusBadge, EmptyState, Money, DateText |
| `src/features/settings/appearance/*` | tema & skala teks |
| `scripts/check-contrast.ts` | uji kontras token |
| `supabase/config.toml`, `supabase/migrations/*`, `supabase/seed.sql`, `supabase/tests/*` | database |
| `e2e/*.spec.ts`, `e2e/helpers/*` | E2E + axe |
| `.github/workflows/ci.yml`, `.github/dependabot.yml`, `public/_headers` | CI & header |

---

### Task 1: Scaffold repo & tooling (T0.01)

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `vitest.config.ts`, `src/test/setup.ts`, `index.html`, `src/main.tsx`, `src/App.tsx` (sementara), `AGENTS.md`
- Test: `src/App.test.tsx`

**Interfaces:**
- Produces: script `pnpm dev | build | lint | typecheck | test | test:e2e | db:test | gen:types`; alias impor `@/` → `src/`.

- [ ] **Step 1:** `git init`, buat `.gitignore` (node_modules, dist, .env*, `supabase/.temp`, `playwright-report`, `test-results`), commit `docs/` dan `AGENTS.md` apa adanya: `git commit -m "docs: add planning documents"`.
- [ ] **Step 2:** Scaffold Vite React-TS dengan pnpm; set `strict` + `noUncheckedIndexedAccess`; alias `@/`; `index.html` `<html lang="id">`, `<title>Warga KIR</title>`.
- [ ] **Step 3:** Pasang ESLint flat config (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y` preset `strict`, `@tanstack/eslint-plugin-query`), Prettier, Vitest (jsdom) + Testing Library + `@testing-library/jest-dom` + MSW (server di `src/test/msw.ts`, dipasang di `src/test/setup.ts`).
- [ ] **Step 4: Tulis test gagal** `src/App.test.tsx`:

```tsx
it('renders the app name', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1, name: 'Warga KIR' })).toBeInTheDocument();
});
```
- [ ] **Step 5:** `pnpm test` → FAIL (App belum punya heading). Implementasikan `App` minimal dengan `<h1>Warga KIR</h1>`. `pnpm test` → PASS; `pnpm lint && pnpm typecheck` → bersih.
- [ ] **Step 6:** `AGENTS.md` sudah ada di root (bagian dari set dokumen) — pastikan perintah di tabelnya cocok dengan script `package.json`; perbarui bila berbeda.
- [ ] **Step 7: Commit** `chore: scaffold vite react ts app with lint and test tooling`.

---

### Task 2: Format, i18n, AppError (T0.06)

**Files:**
- Create: `src/lib/format.ts`, `src/lib/errors.ts`, `src/app/i18n.ts`, `src/locales/id.json`
- Test: `src/lib/format.test.ts`, `src/lib/errors.test.ts`

**Interfaces:**
- Produces:
  - `formatRupiah(amount: number): string` — `Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0})` (pemisah Rp dan angka = NBSP ` `).
  - `formatDate(ts: string | Date, tz = 'Asia/Jakarta'): string` — date-fns-tz pola `d MMM yyyy`, locale `id`.
  - `formatDateTime(ts, tz = 'Asia/Jakarta'): string` — pola `d MMM yyyy, HH.mm`.
  - `formatPeriod(period: string): string` — input `YYYY-MM-01`, pola `MMMM yyyy`.
  - `class AppError extends Error { code: string; messageKey: string; cause?: unknown }`
  - `toAppError(e: unknown): AppError` — Postgres `42501` → `errors.forbidden`; `23505` → `errors.duplicate`; `P0001` → `messageKey = e.message` (mis. `billing.payment_not_pending`); network/`TypeError: Failed to fetch` → `errors.network`; lainnya → `errors.unknown`.
  - `i18n` (i18next) dengan namespace tunggal dari `id.json`; kunci awal: `app.name`, `errors.{forbidden,duplicate,network,unknown,not_found}`, `common.{save,cancel,back,retry,loading,required}`, `status.bill.*` (lihat `docs/04-database-schema.md` §2), `nav.*`.

- [ ] **Step 1: Tulis test gagal** `format.test.ts`:

```ts
expect(formatRupiah(150000)).toBe('Rp 150.000');
expect(formatRupiah(0)).toBe('Rp 0');
expect(formatDate('2026-12-10T03:00:00Z')).toBe('10 Des 2026');
expect(formatDate('2026-11-30T18:00:00Z')).toBe('1 Des 2026');      // Review Focus #1
expect(formatDateTime('2026-12-10T07:05:00Z')).toBe('10 Des 2026, 14.05');
expect(formatPeriod('2026-12-01')).toBe('Desember 2026');
```
- [ ] **Step 2: Tulis test gagal** `errors.test.ts`:

```ts
expect(toAppError({ code: '42501', message: 'x' }).messageKey).toBe('errors.forbidden');
expect(toAppError({ code: '23505', message: 'x' }).messageKey).toBe('errors.duplicate');
expect(toAppError({ code: 'P0001', message: 'billing.payment_not_pending' }).messageKey).toBe('billing.payment_not_pending');
expect(toAppError(new TypeError('Failed to fetch')).messageKey).toBe('errors.network');
expect(toAppError('weird').messageKey).toBe('errors.unknown');
```
- [ ] **Step 3:** `pnpm test src/lib` → FAIL. Implementasikan; tambahkan `id.json` + `i18n.ts`. `pnpm test src/lib` → PASS.
- [ ] **Step 4: Commit** `feat: add formatting, error mapping and i18n`.

---

### Task 3: Design tokens, Tailwind v4, font, uji kontras (T0.02)

**Files:**
- Create: `src/styles/tokens.css`, `src/styles/globals.css`, `scripts/check-contrast.ts`, `scripts/contrast-pairs.ts`
- Modify: `vite.config.ts` (plugin `@tailwindcss/vite`), `src/main.tsx` (impor font `@fontsource-variable/plus-jakarta-sans` + globals)
- Test: `scripts/check-contrast.test.ts`

**Interfaces:**
- Produces: CSS variables palet (`--color-primary-50…900`, `--color-accent-*`, `--color-neutral-*`, `--color-bg`, semantik `success/warning/danger/info -50/-700|-600/-800`) di `:root`, varian gelap di `[data-theme="dark"]` (`03` §2.2); token semantik `--color-surface, --color-text, --color-text-muted, --color-border-control, --color-divider, --color-action, --color-action-hover, --color-on-action, --color-focus`; dipetakan ke Tailwind via `@theme`. Utilitas `.focus-ring` (2px `--color-focus`, offset 2px). `html { font-size: calc(100% * var(--text-scale, 1)) }`.
- Produces: `contrastRatio(fg: string, bg: string): number` dan `CONTRAST_PAIRS: {name, fg, bg, min}[]` (sumber nilai: tabel `03` §2.1, §2.2, §2.5).

- [ ] **Step 1: Tulis test gagal** `check-contrast.test.ts`:

```ts
expect(contrastRatio('#0B7A64', '#FFFFFF')).toBeCloseTo(5.27, 1);
expect(contrastRatio('#7D8983', '#FAF8F5')).toBeCloseTo(3.43, 1);
for (const p of CONTRAST_PAIRS) expect(contrastRatio(p.fg, p.bg), p.name).toBeGreaterThanOrEqual(p.min);
```
`CONTRAST_PAIRS` memuat setiap pasangan di tabel `03` §2 dengan `min` 4.5 (teks), 3 (border kontrol, focus ring, primary-500 teks besar).
- [ ] **Step 2:** `pnpm test scripts` → FAIL. Implementasikan rumus WCAG relative luminance; `CONTRAST_PAIRS` mengambil nilai hex yang sama dengan `tokens.css` (satu sumber: `scripts/contrast-pairs.ts` diekspor juga untuk dibandingkan dengan `tokens.css` — test kedua membaca `tokens.css` dan memastikan setiap hex di `CONTRAST_PAIRS` ada di file itu).
- [ ] **Step 3:** Tulis `tokens.css` + `globals.css` (latar `--color-bg`, teks `--color-text`, `body` 16px/24px, `font-variant-numeric: tabular-nums` untuk `.num`, `scroll-padding-top: 72px; scroll-padding-bottom: 88px`, `@media (prefers-reduced-motion: reduce)` mematikan transisi). `pnpm test scripts` → PASS.
- [ ] **Step 4: Commit** `feat: add asri design tokens with contrast tests`.

---

### Task 4: Router, Query, layout, rute placeholder (T0.04, T0.05)

**Files:**
- Create: `src/app/providers.tsx`, `src/app/queryClient.ts`, `src/app/router.ts`, `src/routes/__root.tsx`, `src/routes/_warga.tsx`, `src/routes/_admin.tsx`, `src/routes/_security.tsx`, rute placeholder untuk setiap baris `02` §5, `src/components/layout/{AppShell,BottomNav,PanicNavButton,Sidebar,PageHeader,SkipLink,RouteFocus}.tsx`, `src/components/common/RouteErrorBoundary.tsx`
- Test: `src/components/layout/BottomNav.test.tsx`, `src/components/layout/RouteFocus.test.tsx`

**Interfaces:**
- Produces: `queryClient` (staleTime 30_000, retry 1); route context `{ queryClient, auth: AuthState }` (diisi Task 8; sementara `auth` stub `{ session: null, claims: null }`).
- Produces: `<PageHeader title: string; backTo?: string; actions?: ReactNode />` merender satu `<h1 tabIndex={-1}>` dan menyetel `document.title = \`${title} — Warga KIR\``.
- Produces: `<RouteFocus />` di root: setelah navigasi, fokus ke `h1` pertama di `main`.
- Produces: `<BottomNav />` 5 item: Beranda `/`, Tagihan `/tagihan`, Darurat `/darurat` (PanicNavButton 64px, `danger-600`), Info `/info`, Akun `/akun`; item aktif `aria-current="page"` + ikon terisi + teks tebal.
- Produces: `<Sidebar groups />` grup admin `03` §6 (Ringkasan, Warga, Keuangan, Keamanan, Komunitas, Operasional, Pengaturan).

- [ ] **Step 1: Tulis test gagal**:

```tsx
// BottomNav.test.tsx
renderWithRouter(<BottomNav />, { path: '/tagihan' });
const links = screen.getAllByRole('link');
expect(links.map(l => l.textContent)).toEqual(['Beranda', 'Tagihan', 'Darurat', 'Info', 'Akun']);
expect(screen.getByRole('link', { name: 'Tagihan' })).toHaveAttribute('aria-current', 'page');
expect(screen.getByRole('link', { name: 'Darurat' })).toHaveAttribute('href', '/darurat');

// RouteFocus.test.tsx
await navigate('/info');
expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
expect(document.title).toBe('Info — Warga KIR');
```
(`renderWithRouter` dibuat di `src/test/renderWithRouter.tsx` memakai `createMemoryHistory`.)
- [ ] **Step 2:** Jalankan → FAIL. Implementasikan router file-based (`@tanstack/router-plugin/vite`), provider, layout dan placeholder (setiap halaman = `PageHeader` + teks "Segera hadir"). Layout `_warga` merender `SkipLink` ("Langsung ke konten" → `#main`), `<main id="main">`, `BottomNav` (≤ 768px) / navigasi atas (> 768px). `_admin` merender `Sidebar` (≥ 1024px) / drawer. `_security` tema gelap default (`data-theme="dark"` pada kontainer). Error boundary per route dengan tombol "Coba lagi".
- [ ] **Step 3:** Jalankan → PASS; `pnpm build` sukses.
- [ ] **Step 4: Commit** `feat: add router, query provider and app shells`.

---

### Task 5: Komponen UI dasar + halaman `/dev/ui` + Playwright/axe (T0.03, sebagian T0.09)

**Files:**
- Create: `src/components/ui/{button,input,textarea,select,combobox,checkbox,radio-group,switch,dialog,sheet,confirm-dialog,alert,card,skeleton,tabs,tooltip,date-picker,file-upload,money-input,phone-input,label,form-field,toaster}.tsx` (`toaster` = `sonner` atas-tengah mobile / bawah-kanan desktop, durasi ≥ 5 s), `src/components/common/{StatusBadge,EmptyState,Money,DateText}.tsx`, `src/lib/money.ts`, `src/lib/phone.ts`, `src/routes/dev.ui.tsx` (hanya `import.meta.env.DEV`), `playwright.config.ts`, `e2e/helpers/axe.ts`, `e2e/dev-ui.spec.ts`
- Test: `src/lib/money.test.ts`, `src/lib/phone.test.ts`, `src/components/ui/button.test.tsx`, `src/components/ui/file-upload.test.tsx`, `src/components/ui/form-field.test.tsx`, `src/components/common/StatusBadge.test.tsx`

**Interfaces:**
- Produces: `parseRupiahInput(text: string): number | null` (`'150.000'`→150000, `'Rp 1.250.000'`→1250000, `''`→null, `'abc'`→null); `normalizePhone(input: string): string | null` (`'0812-3456-7890'`→`'6281234567890'`, `'+62 812 3456 7890'`→`'6281234567890'`, `'812345'`→null; hasil cocok `^62[0-9]{8,13}$`).
- Produces: `<Button variant: 'primary'|'secondary'|'outline'|'ghost'|'destructive'|'accent'; size: 'sm'|'md'|'lg'; loading?: boolean; loadingText?: string>` — tinggi 36/44/52px; saat `loading`: `aria-busy="true"`, `disabled`, teks `loadingText`.
- Produces: `<FormField label: string; required?: boolean; hint?: string; error?: string; children>` — merangkai `<label for>`, teks "(wajib)", `aria-describedby` ke hint & error, `aria-invalid` saat error.
- Produces: `<FileUpload accept: string[]; maxBytes: number; maxFiles: number; onChange(files: File[]): void; capture?: boolean>` — tombol "Pilih file", area tarik-lepas, tombol "Ambil foto" bila `capture`; file ditolak menampilkan pesan `common.file_too_large` (`"Ukuran file {{size}} terlalu besar. Maksimal {{max}}."`) / `common.file_type_invalid`.
- Produces: `<StatusBadge domain: 'bill'|'payment'|'household'|'report'|'panic'|'visitor'; value: string>` — label i18n `status.<domain>.<value>`, gaya & ikon persis tabel `03` §2.4.
- Produces: `expectNoA11yViolations(page: Page): Promise<void>` di `e2e/helpers/axe.ts` (tag `wcag2a, wcag2aa, wcag21aa, wcag22aa`; gagal pada `serious`/`critical`).

- [ ] **Step 1: Tulis test gagal** unit `money.test.ts` & `phone.test.ts` dengan nilai di Interfaces; `button.test.tsx`:

```tsx
render(<Button loading loadingText="Menyimpan…">Simpan</Button>);
const b = screen.getByRole('button', { name: 'Menyimpan…' });
expect(b).toHaveAttribute('aria-busy', 'true');
expect(b).toBeDisabled();
```
`form-field.test.tsx`: input mendapat nama aksesibel = label, `aria-invalid="true"` dan `aria-describedby` menunjuk elemen berisi teks error. `file-upload.test.tsx`: unggah file 6 MB dengan `maxBytes=5*1024*1024` → `onChange` tidak dipanggil, teks error tampil. `StatusBadge.test.tsx`: `domain="bill" value="pending_verification"` → teks "Menunggu verifikasi" dan ikon `aria-hidden`.
- [ ] **Step 2:** Jalankan → FAIL. Tambahkan komponen shadcn (CLI `shadcn add …`) lalu sesuaikan ke token & spesifikasi `03` §6 (radius, tinggi 44, border `--color-border-control`, focus ring). Implementasikan util & komponen kustom. Jalankan → PASS.
- [ ] **Step 3:** Halaman `/dev/ui` menampilkan palet token (dengan rasio kontras dari `contrastRatio`) dan setiap komponen dalam state default/hover/focus/disabled/loading/error, mode terang & gelap.
- [ ] **Step 4: Tulis E2E gagal** `e2e/dev-ui.spec.ts`: buka `/dev/ui` (terang, lalu klik tombol "Mode gelap"), `expectNoA11yViolations`; tekan `Tab` dari awal: elemen fokus pertama adalah "Langsung ke konten". Jalankan `pnpm test:e2e` → perbaiki sampai PASS.
- [ ] **Step 5: Commit** `feat: add accessible base ui components and dev ui page`.

---

### Task 6: Supabase lokal — extensions, enum, tabel inti, trigger (T0.07)

**Files:**
- Create: `supabase/config.toml` (via `supabase init`), `supabase/migrations/20261210000100_init_privileges_extensions.sql`, `…000200_enums.sql`, `…000300_core_structure.sql` (estates, estate_settings **tanpa** FK `default_payment_cash_account_id` — FK ditambahkan di migration keuangan Fase 1, rts, blocks, units, unit_owners), `…000400_identity.sql` (profiles, user_roles, households, residents, `private.resident_identities`, `private.household_identities`, household_invites, invite_attempts, audit_logs, job_runs, app_config), `…000500_core_triggers.sql`
- Test: `supabase/tests/001_core_structure.test.sql`

**Interfaces:**
- Consumes: DDL persis `docs/04-database-schema.md` §1–6 dan §20 (subset trigger tabel inti).
- Produces: fungsi `private.set_updated_at()`, `private.units_fill()`, `private.fill_rt_from_unit()`, `private.residents_fill()`, `private.prevent_delete()`, `private.sync_identity_active()`, `private.handle_new_user()` (trigger `after insert on auth.users` → insert `profiles(id, full_name)` dari `raw_user_meta_data->>'full_name'`), `private.bump_claims_version()` (trigger `user_roles` after insert/update → `profiles.claims_version += 1`).

- [ ] **Step 1:** `supabase init`; aktifkan `[db] major_version = 15` (atau terbaru), Inbucket/Mailpit aktif; migration `…000100` berisi blok "Grant default" `04` §1 + extensions `04` §3.
- [ ] **Step 2: Tulis test gagal** `001_core_structure.test.sql` (pgTAP, `begin; select plan(n); … select * from finish(); rollback;`):

```sql
select has_table('public','units','units exists');
-- trigger fill: label & rt_id dari blok
insert into public.estates(id,name,slug,short_code) values ('00000000-0000-0000-0000-0000000000e1','KIR 2','kir2','KIR2');
insert into public.rts(id,estate_id,number) values ('00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000e1',3);
insert into public.blocks(id,estate_id,rt_id,code) values ('00000000-0000-0000-0000-0000000000bc','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000a3','C');
insert into public.units(estate_id,block_id,number,rt_id,label) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000bc','12',
  '00000000-0000-0000-0000-0000000000a3','x');
select is((select label from public.units where number='12'), 'C-12', 'label filled by trigger');
select throws_ok($$ insert into public.user_roles(estate_id,user_id,role) values ('00000000-0000-0000-0000-0000000000e1', gen_random_uuid(),'ketua_rt') $$, '23514', null, 'ketua_rt requires rt_id');
select ok(not has_table_privilege('anon','public.units','select'), 'anon has no select');
select ok(not has_schema_privilege('authenticated','private','usage'), 'private schema closed');
```
(tambahkan: `residents_one_head_uidx` menolak dua kepala aktif; `prevent_delete` pada `audit_logs`.)
- [ ] **Step 3:** `supabase start && supabase db reset && supabase test db` → FAIL. Tulis migration `000200`–`000500`. Jalankan → PASS.
- [ ] **Step 4:** `pnpm gen:types` (`supabase gen types typescript --local > src/lib/database.types.ts`); buat `src/lib/supabase.ts` → `createClient<Database>(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)`; `.env.example` berisi dua variabel itu.
- [ ] **Step 5: Commit** `feat(db): add core structure and identity schema`.

---

### Task 7: Klaim JWT, helper RLS, policy tabel inti, harness pgTAP, seed (T0.08, T0.09)

**Files:**
- Create: `supabase/migrations/…000600_claims_hook.sql`, `…000700_rls_helpers.sql`, `…000800_rls_core.sql`, `supabase/tests/000_helpers.sql` (schema `tests`), `supabase/tests/002_claims_hook.test.sql`, `supabase/tests/003_rls_core.test.sql`, `supabase/seed.sql`
- Modify: `supabase/config.toml` (`[auth.hook.custom_access_token] enabled = true`, `uri = "pg-functions://postgres/private/custom_access_token_hook"`)
- Create: `src/lib/permissions.ts`; Test: `src/lib/permissions.test.ts`

**Interfaces:**
- Produces SQL: `private.custom_access_token_hook(event jsonb) returns jsonb` — klaim `estate_id, roles, rt_scopes, household_id, household_move_in, occupied_unit_ids, owned_unit_ids, is_household_head, claims_version` persis `docs/05-security.md` §3.1 (`warga` hanya bila resident aktif di household `verified`; peran dari `user_roles` dengan `revoked_at is null`). Grant execute ke `supabase_auth_admin`; revoke dari `authenticated, anon, public`.
- Produces SQL: helper `05` §3.2 (`private.estate_id, has_role, has_any_role, is_board, rt_scopes, my_occupied_unit_ids, my_owned_unit_ids, my_unit_ids, my_move_in, my_household_id, is_household_head, aal2, is_rt_head_of_fresh, has_role_fresh`).
- Produces SQL: policy tabel inti sesuai baris `05` §4 untuk estates, estate_settings, rts, blocks, units, unit_owners, profiles, user_roles, households, residents, household_invites, invite_attempts, audit_logs, job_runs, app_config; grant eksplisit per tabel (`04` §1).
- Produces SQL (`tests` schema): `tests.create_user(p_email text, p_estate uuid, p_roles public.app_role[] default '{}', p_rt uuid default null) returns uuid`; `tests.make_resident(p_user uuid, p_unit uuid, p_status public.household_status default 'verified', p_head boolean default true) returns uuid`; `tests.authenticate_as(p_user uuid, p_aal text default 'aal1')` — membangun klaim via `private.custom_access_token_hook` lalu `set local role authenticated; set local request.jwt.claims = …`; `tests.clear_auth()`.
- Produces TS: `type AppRole = Database['public']['Enums']['app_role'] | 'warga'`; `interface AppClaims { estate_id: string|null; roles: AppRole[]; rt_scopes: string[]; household_id: string|null; household_move_in: string|null; occupied_unit_ids: string[]; owned_unit_ids: string[]; is_household_head: boolean; claims_version: number; aal: 'aal1'|'aal2' }`; `decodeClaims(accessToken: string): AppClaims` (field hilang → default kosong); `hasRole(c: AppClaims, r: AppRole): boolean`; `isBoard(c: AppClaims): boolean` (peran `super_admin, ketua_rw, ketua_rt, bendahara, sekretaris, koordinator_security`).

- [ ] **Step 1: Tulis test gagal** `002_claims_hook.test.sql`:

```sql
-- pending KK → bukan warga (Review Focus #3)
select tests.make_resident(:u1, :unit_c12, 'pending_verification');
select is((private.custom_access_token_hook(jsonb_build_object('user_id',:u1,'claims','{}'::jsonb))->'claims'->'roles'), '[]'::jsonb, 'pending household gives no warga');
select is(jsonb_array_length(private.custom_access_token_hook(jsonb_build_object('user_id',:u1,'claims','{}'::jsonb))->'claims'->'occupied_unit_ids'), 0);
-- verified → warga + unit
-- ketua_rt → rt_scopes berisi rt_id
-- revoke peran (Review Focus #4)
update public.user_roles set revoked_at = now() where user_id = :u2 and role = 'bendahara';
select ok(not ((private.custom_access_token_hook(jsonb_build_object('user_id',:u2,'claims','{}'::jsonb))->'claims'->'roles') ? 'bendahara'), 'revoked role absent');
select ok((select claims_version from public.profiles where id = :u2) >= 2, 'claims_version bumped');
```
(gunakan `\set` atau CTE untuk id; fixture dibuat dengan fungsi `tests.*`.)
- [ ] **Step 2: Tulis test gagal** `003_rls_core.test.sql` — dua estate (E1, E2), RT 01 & RT 03 di E1:
  - warga C-12 (RT 03): `select count(*) from units` = 1 (hanya unitnya); `households` hanya miliknya; `residents` hanya KK-nya.
  - ketua_rt RT 03: `residents` hanya RT 03; residents RT 01 = 0 baris.
  - super_admin E1: 0 baris dari E2 di setiap tabel inti.
  - warga: `insert into user_roles` → `throws_ok '42501'`.
  - `authenticated` tidak bisa `select` dari `private.resident_identities` (`throws_ok '42501'`).
  - `anon`: `select` pada setiap tabel `public` → `throws_ok '42501'`.
- [ ] **Step 3:** `supabase test db` → FAIL. Tulis migration `000600`–`000800`. Jalankan → PASS.
- [ ] **Step 4: Tulis test gagal** `permissions.test.ts`: `decodeClaims` atas JWT buatan (payload base64url) mengembalikan `roles: ['warga','ketua_rt']`, `aal: 'aal2'`; token tanpa klaim kustom → `roles: []`, `estate_id: null`; `isBoard` true untuk `ketua_rt`, false untuk `['warga','security']`. Implementasikan → PASS.
- [ ] **Step 5:** `seed.sql`: estate KIR 2 (`short_code 'KIR2'`), `estate_settings`, RT 01/02/03, blok A–F (2 per RT), 60 rumah (`A-1`…`F-10`), akun lokal via `auth.users` + `auth.identities` (password `Password123!`): `super_admin@kir2.test`, `ketua_rw@kir2.test`, `ketua_rt1@kir2.test` … `ketua_rt3@kir2.test`, `bendahara@kir2.test`, `sekretaris@kir2.test`, `koordinator@kir2.test`, `security1@kir2.test`, `security2@kir2.test`, `warga.c12@kir2.test` (kepala KK verified di C-12 + 3 anggota), `warga.pending@kir2.test` (KK pending di A-3). `supabase db reset` sukses; login `warga.c12@kir2.test` via `supabase-js` di skrip cek → JWT berisi `occupied_unit_ids` C-12.
- [ ] **Step 6: Commit** `feat(db): add jwt claims hook, rls helpers and core policies`.

---

### Task 8: Autentikasi — sesi, guard, daftar/masuk/lupa sandi (T0.11)

**Files:**
- Create: `src/features/auth/{session.ts,useAuth.ts,guards.ts}`, `src/features/auth/components/{SignUpForm,SignInForm,ForgotPasswordForm,ResetPasswordForm}.tsx`, `src/features/auth/schemas.ts`, rute `src/routes/{masuk,daftar,lupa-sandi,atur-sandi,menunggu-verifikasi,403}.tsx` (`/403`: pesan ramah + tautan ke beranda), `src/routes/daftar.kode.tsx` (placeholder "Masukkan kode rumah" — fungsi penuh di Fase 1 T1.02), `supabase/templates/{confirmation,recovery,invite,magic_link}.html` (bahasa Indonesia)
- Test: `src/features/auth/guards.test.ts`, `src/features/auth/schemas.test.ts`, `e2e/auth.spec.ts`

**Interfaces:**
- Consumes: `supabase`, `decodeClaims`, `AppClaims`, `isBoard`.
- Produces: `type AuthState = { session: Session | null; claims: AppClaims | null; nextAal: 'aal1' | 'aal2' | null }` (`nextAal` diisi Task 9; sampai saat itu `null`); `AuthProvider` (berlangganan `onAuthStateChange`, menyimpan `claims` hasil `decodeClaims`), `useAuth(): AuthState & { signOut(): Promise<void>; refresh(): Promise<void> }`.
- Produces: `resolveGuard(auth: AuthState, area: 'warga'|'admin'|'security', pathname: string): { redirect: string } | null` — urutan aturan:
  1. tanpa sesi → `{redirect: '/masuk?redirect=' + pathname}`
  2. `claims.estate_id === null` → `/daftar/kode`
  3. area `warga`: tanpa peran `warga` dan bukan staf (`isBoard` atau `security`) → `/menunggu-verifikasi`
  4. area `admin`: `!isBoard` → `/403`; `aal !== 'aal2'` → `/akun/keamanan/mfa?redirect=…` (dipakai Task 9)
  5. area `security`: tanpa `security`/`koordinator_security` → `/403`
  6. selain itu `null`.
- Produces: `signUpSchema` (zod): `full_name` 2–120, `email`, `password` ≥ 8, `consent` harus `true` (pesan `auth.consent_required`).

- [ ] **Step 1: Tulis test gagal** `guards.test.ts` untuk keenam aturan, termasuk (Review Focus #2):

```ts
expect(resolveGuard({ session: s, claims: { ...empty, estate_id: null } }, 'warga', '/'))
  .toEqual({ redirect: '/daftar/kode' });
expect(resolveGuard({ session: s, claims: { ...base, roles: ['ketua_rt'], aal: 'aal1' } }, 'admin', '/admin'))
  .toEqual({ redirect: '/akun/keamanan/mfa?redirect=%2Fadmin' });
```
`schemas.test.ts`: `consent: false` gagal dengan `auth.consent_required`; password 7 karakter gagal.
- [ ] **Step 2:** Jalankan → FAIL. Implementasikan; pasang `resolveGuard` di `beforeLoad` layout `_warga/_admin/_security` (lempar `redirect`). Form memakai TanStack Form + `FormField`, `autocomplete` (`name`, `email`, `new-password`/`current-password`), password boleh ditempel, tombol tampil/sembunyi sandi. `signUp` mengirim `options.data.full_name` dan `emailRedirectTo` = `${origin}/masuk`; simpan persetujuan privasi (`privacy_consent_version`, `privacy_consent_at`) lewat update `profiles` setelah login pertama (grant UPDATE kolom tersebut untuk `id = auth.uid()` ditambahkan di migration `…000900_profiles_consent.sql` + pgTAP). Jalankan unit → PASS.
- [ ] **Step 3: Tulis E2E gagal** `e2e/auth.spec.ts`: daftar akun baru → buka email konfirmasi di Mailpit (`http://127.0.0.1:54324` API) → klik tautan → masuk → diarahkan ke `/daftar/kode`; login `warga.c12@kir2.test` → `/` menampilkan beranda; login `warga.pending@kir2.test` → `/menunggu-verifikasi`; lupa sandi mengirim email; `expectNoA11yViolations` di setiap halaman auth. Jalankan → perbaiki sampai PASS.
- [ ] **Step 4: Commit** `feat(auth): add sign up, sign in, password reset and route guards`.

---

### Task 9: MFA TOTP & guard `aal2` (T0.12)

**Files:**
- Create: `src/features/auth/mfa/{MfaEnroll,MfaChallenge}.tsx`, `src/features/auth/mfa/api.ts`, rute `src/routes/_warga/akun.keamanan.mfa.tsx`, `src/routes/mfa-verifikasi.tsx`
- Test: `src/features/auth/mfa/api.test.ts` (MSW), `e2e/mfa.spec.ts`

**Interfaces:**
- Consumes: `resolveGuard` aturan 4, `useAuth().refresh`.
- Produces: `enrollTotp(): Promise<{ factorId: string; qrSvg: string; secret: string }>`, `verifyTotp(factorId: string, code: string): Promise<void>` (challenge + verify, lalu `refresh()`), `getAal(): Promise<{ current: 'aal1'|'aal2'; next: 'aal1'|'aal2' }>`.
- Produces: helper E2E `loginWithMfa(page: Page, email: string): Promise<void>` di `e2e/helpers/mfa.ts` (enroll bila belum, lalu verifikasi; simpan secret per email di memori proses test) — dipakai Task 10.
- Produces: alur: pengurus berfaktor terverifikasi tetapi sesi `aal1` → `/mfa-verifikasi?redirect=…`; tanpa faktor → `/akun/keamanan/mfa?redirect=…` (enroll: QR + kode rahasia yang bisa disalin sebagai alternatif teks, input 6 digit `autocomplete="one-time-code"` `inputmode="numeric"`).

- [ ] **Step 1: Tulis test gagal** `api.test.ts`: `verifyTotp` memanggil `mfa.challenge` lalu `mfa.verify` dengan `challengeId` hasil challenge, dan memanggil `refresh`; kode bukan 6 digit → melempar `AppError` `auth.mfa_code_invalid` tanpa memanggil API.
- [ ] **Step 2:** Implementasikan → PASS. Perbarui `resolveGuard` aturan 4: bila `getAal().next === 'aal2'` arahkan ke `/mfa-verifikasi`, selain itu ke enroll (guard menerima `nextAal` di `AuthState`, diisi `AuthProvider`).
- [ ] **Step 3: Tulis E2E gagal** `e2e/mfa.spec.ts`: login `bendahara@kir2.test` → buka `/admin` → diarahkan ke enroll → ambil `secret` dari UI → buat kode dengan `otpauth` (devDependency khusus test; catat alasan di PR) → verifikasi → `/admin` terbuka; logout + login ulang → `/admin` mengarah ke `/mfa-verifikasi`. axe bersih. Jalankan → PASS.
- [ ] **Step 4: Commit** `feat(auth): add totp mfa enrollment and aal2 admin guard`.

---

### Task 10: Tema, Mode Teks Besar, PWA, header keamanan (T0.13, T0.15)

**Files:**
- Create: `src/features/settings/appearance/{useAppearance.ts,AppearanceForm.tsx}`, rute `src/routes/_warga/akun.tampilan.tsx`, `public/icons/*` (192, 512, maskable), `public/_headers`
- Modify: `vite.config.ts` (`vite-plugin-pwa` `registerType: 'prompt'`, runtime caching `02` §9), `src/app/providers.tsx` (toast "Versi baru tersedia — Muat ulang")
- Test: `src/features/settings/appearance/useAppearance.test.ts`, `e2e/reflow.spec.ts`

**Interfaces:**
- Produces: `useAppearance(): { theme: 'system'|'light'|'dark'; textScale: 1 | 1.125 | 1.25; setTheme(t): void; setTextScale(s): void }` — menyetel `document.documentElement.dataset.theme` (atau mengikuti `prefers-color-scheme` untuk `system`) dan `--text-scale`; disimpan di `localStorage` (`wk.appearance`) dan, bila login, di `profiles.theme` / `profiles.text_scale`.
- Produces: `public/_headers` berisi CSP & header persis `docs/05-security.md` §8.

- [ ] **Step 1: Tulis test gagal** `useAppearance.test.ts`: `setTextScale(1.25)` → `getComputedStyle(document.documentElement).getPropertyValue('--text-scale')` = `1.25` dan nilai tersimpan; `setTheme('dark')` → `data-theme="dark"`.
- [ ] **Step 2:** Implementasikan + form Tampilan (radio group Terang/Gelap/Sistem; Ukuran teks Normal/Besar/Sangat besar). → PASS.
- [ ] **Step 3: Tulis E2E gagal** `e2e/reflow.spec.ts` (Review Focus #5): viewport 320×640, `textScale 1.25`, halaman `/`, `/tagihan`, `/admin` (login `super_admin@kir2.test` via `loginWithMfa`), `/security`: `document.documentElement.scrollWidth <= 320`; fokus elemen terakhir di `main` dengan `Tab` → `boundingBox().bottom` < posisi atas BottomNav. Juga zoom 200% setara (viewport 640 CSS px pada skala 2). Jalankan → perbaiki layout sampai PASS.
- [ ] **Step 4:** PWA: manifest (`name: 'Warga KIR'`, `theme_color: '#08614F'`, `background_color: '#FAF8F5'`, `lang: 'id'`); `pnpm build && pnpm preview` lalu Lighthouse CLI kategori PWA "installable" lulus (catat skor di PR).
- [ ] **Step 5: Commit** `feat: add theme, large text mode, pwa and security headers`.

---

### Task 11: CI GitHub Actions (T0.10)

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/dependabot.yml`, `.gitleaks.toml` (opsional allowlist `supabase/seed.sql` untuk password lokal)

**Interfaces:**
- Produces: job `ci` pada `pull_request` & `push` ke `main`: checkout → pnpm install (cache) → `pnpm lint` → `pnpm typecheck` → `pnpm test` → `supabase/setup-cli` → `supabase start` → `supabase db reset` → `supabase test db` → cek tipe tergenerasi sama (`pnpm gen:types && git diff --exit-code src/lib/database.types.ts`) → `pnpm build` → Playwright (Chromium + Pixel 7) → unggah laporan. Job `gitleaks` terpisah. Dependabot mingguan untuk npm & github-actions.

- [ ] **Step 1:** Tulis workflow; jalankan lokal dengan `act` bila tersedia, atau dorong ke branch percobaan dan pastikan semua job hijau.
- [ ] **Step 2:** Uji negatif: buat commit sementara yang menambah tabel tanpa `enable row level security` → `supabase test db` gagal karena test generik berikut (tambahkan ke `003_rls_core.test.sql`):

```sql
select is(
  (select count(*) from pg_tables where schemaname='public' and not rowsecurity), 0::bigint,
  'every public table has RLS enabled');
```
Kembalikan commit sementara.
- [ ] **Step 3: Commit** `ci: add lint, test, db test, e2e and secret scanning pipeline`.

---

### Task 12: Staging & Sentry (T0.14) — butuh tindakan pengurus

**Files:**
- Create: `.github/workflows/deploy-staging.yml`, `src/app/sentry.ts`
- Consumes: `docs/runbooks/setup-lingkungan.md` §B (sudah ada)
- Modify: `src/main.tsx` (init Sentry bila `VITE_SENTRY_DSN` ada)

**Interfaces:**
- Produces: `initSentry()` dengan `sendDefaultPii: false` dan `beforeSend` yang menghapus kunci `nik`, `phone`, `email`, `password` dari `event.extra`/`request.data`.
- Produces: workflow `deploy-staging` pada push ke `main`: `supabase link --project-ref $STAGING_REF` → `supabase db push` → `supabase functions deploy` (belum ada fungsi; langkah tetap disiapkan) → build dengan env staging → `wrangler pages deploy dist --project-name warga-kir-staging`.

- [ ] **Step 1: Tulis test gagal** `src/app/sentry.test.ts`: `scrubEvent({ extra: { nik: '3275…', note: 'ok' } })` → `extra` tanpa `nik`, `note` tetap.
- [ ] **Step 2:** Implementasikan `scrubEvent` + `initSentry` → PASS.
- [ ] **Step 3:** Cocokkan nama secret di workflow dengan `docs/runbooks/setup-lingkungan.md` §B langkah 6; minta pengurus menjalankan langkah 👤. Agent **tidak** membuat akun atau memasukkan kredensial.
- [ ] **Step 4:** Setelah pengurus mengisi secret: push ke `main` → deploy hijau → buka URL staging, login akun uji staging yang dibuat pengurus.
- [ ] **Step 5: Commit** `ci: add staging deploy workflow and sentry with pii scrubbing`.

---

## Selesai Fase 0 bila

- `pnpm lint && pnpm typecheck && pnpm test && supabase test db && pnpm test:e2e` hijau lokal dan di CI.
- Semua rute `02` §5 ada (placeholder), guard berfungsi untuk setiap area, MFA wajib di `/admin`.
- `/dev/ui` lulus axe; uji reflow 320px/125% lulus.
- Staging ter-deploy (setelah pengurus menyiapkan akun).
