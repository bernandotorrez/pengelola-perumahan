# 02 — Arsitektur & Konvensi Teknis

## 1. Pendekatan yang Dipertimbangkan

| | Pendekatan | Kelebihan | Kekurangan | Status |
|---|---|---|---|---|
| **A** | **Satu SPA React (Vite + TanStack Router/Query) → web/PWA + APK via Capacitor.** Frontend bicara langsung ke Supabase (dilindungi RLS); logika istimewa di Postgres RPC + Edge Functions + pg_cron | Satu kode & satu stack; paling murah dirawat; cocok untuk AI Agent; Capacitor memberi akses native (push, kanal alarm, kamera) | Rasa APK sedikit kurang "native" dibanding RN (tidak signifikan untuk app administrasi) | ✅ **Dipilih (D11)** |
| B | TanStack Start (SSR, server functions) + Capacitor | Server functions & SSR | Capacitor butuh build statis → dua mode build; server functions tumpang tindih dengan Edge Functions; SSR tak berguna untuk app privat | ❌ |
| C | Web TanStack + React Native (Expo) terpisah | Rasa native terbaik | Dua kode per fitur → kerja ±2×, risiko perilaku beda | ❌ |

**Prinsip arsitektur:**
1. **Database adalah penjaga keamanan.** Semua otorisasi data ditegakkan oleh RLS + fungsi `SECURITY DEFINER` yang memeriksa peran. Frontend hanya menyembunyikan UI; tidak pernah menjadi satu-satunya penjaga.
2. **Operasi multi-tabel/atomik = RPC Postgres** (mis. menyetujui pembayaran: update tagihan + buat kuitansi + transaksi kas dalam satu transaksi).
3. **Operasi butuh rahasia/pihak ketiga = Edge Function** (push FCM, webhook gateway, halaman publik QR tamu, verifikasi kuitansi publik).
4. **Pekerjaan terjadwal = pg_cron** (memanggil fungsi SQL langsung, atau Edge Function via `pg_net`).
5. **Real-time hanya untuk yang butuh** (panic, antrean tamu, notifikasi). Sisanya TanStack Query + invalidasi.

## 2. Diagram Arsitektur

```mermaid
flowchart LR
  subgraph Client["Klien (satu kode React)"]
    WEB[Web / PWA<br/>Cloudflare Pages]
    APK[APK Android<br/>Capacitor]
  end
  subgraph Supabase
    AUTH[Auth<br/>+ Custom Access Token Hook]
    PG[(Postgres<br/>RLS + RPC + Triggers)]
    ST[Storage<br/>bucket privat]
    RT[Realtime]
    EF[Edge Functions<br/>Deno]
    CRON[pg_cron + pg_net]
    VAULT[Vault<br/>kunci NIK, FCM]
  end
  FCM[Firebase Cloud Messaging]
  HIK[Hik-Connect app]
  PGW[Midtrans/Xendit<br/>Fase 5]

  WEB & APK -->|supabase-js: REST/RPC| PG
  WEB & APK --> AUTH
  WEB & APK -->|signed URL| ST
  WEB & APK <-->|websocket| RT
  WEB & APK -->|invoke| EF
  CRON --> PG
  CRON -->|pg_net HTTP| EF
  PG -->|pg_net on insert panic/notif| EF
  EF --> FCM --> APK & WEB
  EF --> PG
  VAULT -.-> PG
  APK -.->|deep link| HIK
  PGW -->|webhook| EF
```

## 3. Stack & Dependensi

> Gunakan versi stabil terbaru pada saat Fase 0 dimulai; versi di bawah adalah *minimum*. Tambah dependensi baru = catat alasan di PR.

| Area | Paket | Catatan |
|---|---|---|
| Bahasa | TypeScript ≥ 5.6, `strict: true`, `noUncheckedIndexedAccess: true` | |
| Build | Vite ≥ 6, `@vitejs/plugin-react` | |
| UI runtime | React ≥ 19, React DOM | |
| Routing | `@tanstack/react-router` + `@tanstack/router-plugin` (file-based routes) | type-safe search params dengan zod |
| Data | `@tanstack/react-query` v5 + devtools | |
| Tabel | `@tanstack/react-table` v8 | daftar pengurus |
| Form | `@tanstack/react-form` + `zod` (validator adapter) | |
| Virtualisasi | `@tanstack/react-virtual` | daftar panjang (warga, log tamu) |
| Backend client | `@supabase/supabase-js` v2 | |
| Styling | Tailwind CSS v4, `tailwind-merge`, `clsx`, `class-variance-authority` | |
| Komponen | **HeroUI v3** (`@heroui/react`, `@heroui/styles`; React Aria + Tailwind v4) untuk Card, Alert, Input, TextArea, Skeleton, Chip dan kelas tombol; Radix primitives (Dialog, Select, Tabs, Checkbox, Switch, Tooltip) dengan tampilan HeroUI. Pembungkus di `src/components/ui`, tema di `src/styles/heroui-theme.css` | D36. HeroUI Native tidak dipakai (APK = Capacitor, D11) |
| Ikon | `@iconify/tailwind4` + `@iconify-json/lucide` (ikon CSS), dibungkus `src/components/icons` | D37. Tanpa emoji. Jalankan `node scripts/generate-icons.mjs` setelah menambah ikon baru |
| Grafik | `recharts` | selalu sertakan tabel alternatif (a11y) |
| Tanggal | `date-fns` + `date-fns-tz`, locale `id` | |
| Markdown | `react-markdown` + `rehype-sanitize` | pengumuman, deskripsi |
| PDF | `@react-pdf/renderer` (lazy-load) | kuitansi, laporan |
| Excel | `xlsx` (SheetJS, lazy-load) | ekspor |
| QR buat | `qrcode` | QR tamu |
| QR scan | `@zxing/browser` (web) / `@capacitor-mlkit/barcode-scanning` (APK) | |
| Pemutar HLS (CCTV) | `hls.js` (hanya di halaman `player.html`, tidak ada di bundel aplikasi utama) | tayangan langsung `.m3u8`, D58; Chrome dan Firefox tidak memutar HLS sendiri |
| Peta GPS darurat | Leaflet 1.9 | Dimuat langsung di detail kejadian yang memiliki koordinat GPS. Ubin dari OpenStreetMap. |
| Kompres gambar | `browser-image-compression` | sebelum unggah |
| i18n | `i18next` + `react-i18next` | `src/locales/id.json` |
| Notifikasi UI | `sonner` (toast) | `aria-live` bawaan |
| PWA | `vite-plugin-pwa` (Workbox) | |
| Native | `@capacitor/core`, `@capacitor/android`, `@capacitor/push-notifications`, `@capacitor/local-notifications`, `@capacitor/haptics`, `@capacitor/geolocation`, `@capacitor/camera`, `@capacitor/app`, `@capacitor/share`, `@capacitor/preferences`, `@capacitor/splash-screen`, `@capacitor/status-bar` | |
| Push web | `firebase` (messaging only, lazy) | |
| Error | `@sentry/react`, `@sentry/capacitor` | |
| Test | `vitest`, `@testing-library/react`, `@testing-library/user-event`, `msw`, `@playwright/test`, `@axe-core/playwright`, pgTAP (via `supabase test db`) | |
| Lint | ESLint (flat config) + `typescript-eslint`, `eslint-plugin-jsx-a11y`, `eslint-plugin-react-hooks`, `@tanstack/eslint-plugin-query`, Prettier | |

## 4. Struktur Folder

```
/
├─ docs/                          # dokumen ini
├─ supabase/
│  ├─ config.toml
│  ├─ migrations/                 # YYYYMMDDHHMMSS_<nama>.sql, berurutan, tidak pernah diedit setelah merge
│  ├─ seed.sql                    # data dev: 1 estate, 3 RT, 6 blok, 60 rumah, akun per peran
│  ├─ tests/                      # pgTAP: *_rls.test.sql, *_rpc.test.sql
│  └─ functions/
│     ├─ _shared/                 # cors.ts, supabase-admin.ts, fcm.ts, auth.ts, errors.ts
│     ├─ send-push/
│     ├─ panic-dispatch/
│     ├─ visitor-pass-public/
│     ├─ receipt-verify-public/
│     ├─ invite-redeem/
│     └─ payment-webhook/         # Fase 5
├─ android/                       # dibuat `npx cap add android`, di-commit
├─ src/
│  ├─ main.tsx
│  ├─ app/                        # provider: QueryClient, Router, Auth, Theme, i18n
│  ├─ routes/                     # TanStack file-based routes (lihat §5)
│  ├─ features/                   # per modul: <modul>/{api.ts, queries.ts, schemas.ts, components/, hooks/}
│  │  ├─ auth/  residents/  billing/  finance/  compliance/  reports/  assets/
│  │  ├─ cctv/  umkm/  panic/  announcements/  security-shifts/  events/
│  │  ├─ visitors/  maintenance/  vendors/  polls/  documents/  notifications/  settings/
│  ├─ components/
│  │  ├─ ui/                      # pembungkus HeroUI/Radix (Button, Dialog, ...) – sudah disesuaikan token
│  │  ├─ layout/                  # DashboardShell, SidebarNav, navigation, PageHeader
│  │  └─ common/                  # EmptyState, StatusBadge, Money, DateText, FileUpload, ...
│  ├─ lib/
│  │  ├─ supabase.ts              # createClient<Database>
│  │  ├─ database.types.ts        # GENERATED – jangan diedit manual
│  │  ├─ format.ts                # formatRupiah, formatDate (id-ID, Asia/Jakarta)
│  │  ├─ permissions.ts           # helper UI dari klaim JWT (bukan pengganti RLS)
│  │  ├─ storage.ts               # upload + kompres + signed URL
│  │  ├─ native/                  # wrapper Capacitor (isNative, push, haptics, scanner)
│  │  └─ errors.ts                # pemetaan kode error Postgres/RPC → pesan i18n
│  ├─ locales/id.json
│  ├─ styles/                     # tokens.css (CSS variables), globals.css
│  └─ test/                       # setup, factories, msw handlers
├─ e2e/                           # Playwright: *.spec.ts (+ axe)
├─ capacitor.config.ts
├─ AGENTS.md                      # ringkasan aturan dari docs/README.md §3 untuk agent
└─ package.json
```

## 5. Peta Rute

Prefiks: `/` = area warga (mobile-first), `/admin` = area pengurus (desktop-first, responsif), `/security` = mode security (mobile, tombol besar), `/platform` = konsol platform (D41, hanya di host tanpa perumahan), rute publik tanpa login.

| Rute | Layar | Peran |
|---|---|---|
| `/masuk`, `/daftar`, `/daftar/kode`, `/lupa-sandi`, `/atur-sandi` | Auth | publik |
| `/undangan/$token` | Terima undangan anggota | publik → login |
| `/menunggu-verifikasi` | Status KK pending | akun pending |
| `/` | Beranda warga | warga |
| `/tagihan`, `/tagihan/bayar`, `/tagihan/riwayat`, `/kuitansi/$id` | E-IPL | warga |
| `/keluarga`, `/keluarga/anggota/$id`, `/keluarga/undang` | Data KK | warga (kepala KK edit) |
| `/info`, `/info/$id` | Pengumuman | semua |
| `/kegiatan`, `/kegiatan/$id` | Kegiatan | semua |
| `/lapor`, `/lapor/baru`, `/lapor/$id` | Laporan warga | warga |
| `/tamu`, `/tamu/baru`, `/tamu/$id` | Tamu | warga |
| `/aset`, `/aset/$id`, `/aset/pinjaman` | Peminjaman | warga |
| `/umkm`, `/umkm/$id`, `/umkm/usaha-saya` | UMKM | warga |
| `/voting`, `/voting/$id` | Voting | warga |
| `/cctv` | CCTV | semua |
| `/kas` | Ringkasan kas | warga |
| `/dokumen` | Dokumen publik | warga |
| `/darurat`, `/darurat/$id` | Panic (kirim & status) | semua |
| `/notifikasi`, `/akun`, `/akun/keamanan`, `/akun/privasi` | Akun | semua |
| `/security` | Beranda security: shift, tombol Scan, Tamu manual, Panic aktif | security |
| `/security/scan`, `/security/tamu`, `/security/tamu/baru`, `/security/panic/$id`, `/security/jadwal`, `/security/perawatan` | | security |
| `/admin` | Dasbor pengurus | pengurus |
| `/admin/warga`, `/admin/warga/verifikasi`, `/admin/warga/$householdId`, `/admin/struktur` (RT/blok/rumah), `/admin/statistik` | F01/F19 | |
| `/admin/tagihan`, `/admin/tagihan/verifikasi`, `/admin/tagihan/tarif`, `/admin/iuran` | F12 | bendahara |
| `/admin/kas`, `/admin/kas/transaksi`, `/admin/kas/laporan`, `/admin/kepatuhan` | F02/F13 | |
| `/admin/pengumuman`, `/admin/kegiatan`, `/admin/rapat`, `/admin/laporan`, `/admin/aset`, `/admin/umkm`, `/admin/voting`, `/admin/cctv`, `/admin/security/jadwal`, `/admin/tamu`, `/admin/panic`, `/admin/maintenance` (+ `/:id`), `/admin/fasilitas`, `/admin/vendor` (+ `/:id`), `/admin/dokumen` | | sesuai matriks |
| `/admin/pengaturan`, `/admin/pengaturan/peran`, `/admin/audit` | | super_admin |
| `/platform` | Konsol platform: daftar perumahan, buat, (non)aktifkan, undang Admin Sistem pertama, salin tautan | admin platform (aal2) |
| `/platform/mfa` | Pendaftaran MFA admin platform (tingkat atas, tanpa estate) | admin platform |
| `/g/$token` | Kartu QR tamu publik | publik |
| `/verifikasi/kuitansi/$code` | Verifikasi kuitansi publik | publik |

**Route guard:** `beforeLoad` di layout `_warga`, `_admin`, `_security` memeriksa sesi + klaim peran + `aal` (untuk `_admin`). Gagal → redirect ke `/masuk` atau layar 403 yang ramah.

**Konsol platform (T5.04):** `/platform` adalah rute tingkat atas, **bukan** di bawah `_warga`/`_admin`, karena akun admin platform tidak punya `estate_id` (guard perumahan akan melempar ke `/daftar/kode`). `beforeLoad` di `src/routes/platform.tsx` memakai `resolvePlatformGuard` (`src/features/platform/guard.ts`): sesi → RPC `is_platform_admin()` → `aal2`. Belum ada faktor MFA → `/platform/mfa` (rute `platform_.mfa`, di luar layout `/platform`, memakai `MfaEnroll`; `/akun/keamanan/mfa` butuh perumahan sehingga tidak dipakai); faktor ada tetapi sesi `aal1` → `/mfa-verifikasi?redirect=`; bukan admin platform → `/403`. Cangkangnya `DashboardShell area="platform"` (satu grup "Perumahan", tanpa tombol panic, notifikasi, atau tautan perumahan, dan tidak membaca tabel `profiles`). Halamannya hanya memanggil RPC `platform_*` dan Edge Function `platform-invite-admin`; tidak pernah membaca tabel domain.

### 5.1 Resolver tenant (D41)
`src/lib/tenant.ts` (fungsi murni, diuji di `tenant.test.ts`) menentukan slug perumahan dari host:

| Host | Hasil |
|---|---|
| `satupagar.web.id`, `www.`, `app.` (basis dari `VITE_BASE_DOMAIN`) | tanpa tenant (host platform) |
| `<slug>.satupagar.web.id` | `<slug>` (satu tingkat saja, bentuk label DNS) |
| `<slug>.localhost` | `<slug>` (dev/e2e) |
| `localhost`, `127.0.0.1`, IP lain | `?estate=<slug>` (diingat per tab di `sessionStorage`), lalu `VITE_DEFAULT_ESTATE_SLUG`, selain itu **tanpa tenant** |
| host lain (pratinjau, bertingkat) | tanpa tenant |

Tanpa tenant, aplikasi berperilaku persis seperti sebelumnya (e2e di `127.0.0.1:4173` tidak berubah). `TenantProvider` (`src/features/tenant/`) memanggil RPC publik `get_estate_public(slug)` (react-query, `staleTime` 10 menit) dan menghasilkan status `none | loading | found | not_found | inactive | error`; `TenantGate` di `providers.tsx` mengganti seluruh aplikasi dengan layar "Perumahan tidak ditemukan" / "Perumahan sedang dinonaktifkan" / gagal-muat (tetap `main#main`, `h1`, skip link). `AuthLayout` dan halaman masuk/daftar/lupa sandi/undangan menampilkan nama perumahan (`SatuPagar · <nama>`) bila ada tenant. Subdomain hanya alamat, **bukan** batas keamanan: isolasi tetap `estate_id` + RLS.

`EstateMismatchGate` (di `__root.tsx`) memanggil `get_my_estate_slug()` setelah login. Bila akun milik perumahan lain (atau berada di host platform pada domain sungguhan namun punya perumahan) dan bukan admin platform, halaman diganti pemberitahuan "Akun ini terdaftar di Perumahan <slug>" dengan tombol ke alamat perumahannya (`<protocol>//<slug>.<basis><port><path>`; sesi per origin sehingga harus masuk lagi di sana) dan tombol keluar. Hanya slug milik sendiri yang ditampilkan. Di host `localhost`/IP tanpa tenant tidak melakukan apa-apa.

### 5.2 Akses halaman admin dan penolakan per perumahan (D43)
Aturan dasar tetap `ADMIN_ACCESS` (`src/components/layout/navigation.ts`): satu sumber untuk sidebar, breadcrumb, guard rute, dan tautan kondisional (`useOperationsAccess().canOpen`). D43 menambahkan **penolakan halaman** per perumahan yang hanya menyempitkan aturan itu. Alurnya:

1. **Sumber data.** RPC `get_page_access_overrides()` (semua peran pengurus, tanpa `aal2`) mengembalikan `[{role, path}]`. Klien membungkusnya di `src/features/rbac/api.ts` dengan kunci cache `['rbac','overrides', estateId]` (kunci memuat `estate_id` agar pergantian akun di tab yang sama tidak memperlihatkan data perumahan lain) dan `staleTime` 60 detik.
2. **Aturan efektif (satu fungsi).** `mayOpenAdminPath(claims, path, denies?)`: `super_admin` selalu lolos; selain itu **ada** peran yang dipegang yang termasuk dalam `ADMIN_ACCESS[path]` dan pasangan (peran itu, path) tidak ditolak. `canSeeItem`, `filterNav`, dan `canAccessPath` menerima parameter `denies` opsional; tanpa `denies` hasilnya identik dengan perilaku lama. `/admin` dan `/admin/pengaturan/peran` tidak pernah dapat ditolak (dijaga juga di klien, cermin `rbac.protected_path`).
3. **Guard rute.** `beforeLoad` di `src/routes/_admin.tsx` memuat penolakan lewat `loadPageDenies(queryClient, estateId)` sebelum `resolveGuard(auth, 'admin', pathname, denies)`. Hanya dipanggil untuk pengurus bukan-`super_admin` yang sudah `aal2`. **Gagal-terbuka:** galat jaringan/RPC mengembalikan cache terakhir atau daftar kosong (aturan bawaan), sehingga kegagalan fetch tidak pernah mengunci pengguna dari halaman bawaannya. Hasil fetch disimpan ke cache yang sama sehingga menu langsung konsisten.
4. **Menu.** `SidebarBody` di `DashboardShell` memakai `usePageAccessDenies` (react-query, aktif hanya di area `admin` dengan `aal2`); selagi memuat atau bila gagal memakai bawaan. Layar yang hanya perlu memilih antara tautan dan teks memakai `useCachedPageAccessDenies` (membaca cache, tidak memicu fetch).
5. **Penulisan.** Hanya halaman Peran & Akses (super_admin) yang menulis lewat RPC `set_page_access` / `reset_page_access` (pembaruan optimistis dengan rollback saat galat, lalu invalidasi kunci di atas). Efek ke pengguna lain terlihat pada muat ulang berikutnya (maks. ±60 detik atau saat jendela difokuskan kembali).

Ini pembatasan **UI/rute**, bukan perlindungan data (§1 butir 1): RLS dan RPC tidak membaca penolakan. Peran kustom tidak melewati jalur ini: penetapannya menjadi baris `user_roles` biasa sehingga klaim JWT dan `ADMIN_ACCESS` bekerja tanpa perubahan.

## 6. Konvensi Kode

### 6.1 Data fetching
- Semua akses Supabase lewat `features/<modul>/api.ts` (fungsi murni async yang melempar `AppError`).
- Query key factory per modul: `billingKeys.list(filters)`, `billingKeys.detail(id)`.
- `queryOptions()` didefinisikan di `queries.ts` dan dipakai di loader route (`ensureQueryData`) **dan** komponen (`useSuspenseQuery`).
- Mutasi: `useMutation` + `onSuccess` invalidasi key terkait + toast. Optimistic update hanya untuk aksi ringan (tandai dibaca, RSVP).
- `staleTime` default 30 s; data referensi (RT, blok, kategori) 10 menit.
- Paginasi berbasis **keyset** (`created_at, id`) untuk log besar (tamu, audit, notifikasi); offset boleh untuk tabel pengurus < 1.000 baris.

### 6.2 Form
- TanStack Form + zod schema di `schemas.ts` (sumber validasi yang sama dipakai di test).
- Validasi saat blur + submit; pesan error di bawah field, terhubung via `aria-describedby`; ringkasan error di atas form + fokus ke field pertama yang salah.
- Tombol submit tidak pernah di-`disabled` hanya karena form belum valid (a11y) — tampilkan error saat ditekan. Disabled hanya saat `isSubmitting`.

### 6.3 Error
- `AppError { code, messageKey, cause }`. Pemetaan: Postgres `42501` (RLS) → `errors.forbidden`; `23505` → `errors.duplicate`; RPC melempar `RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'billing.already_pending'` → key i18n langsung.
- Error boundary per route dengan tombol "Coba lagi".

### 6.4 Format
- `formatRupiah(150000)` → `Rp 150.000` (`Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0})`).
- `formatDate(ts)` → `10 Des 2026`; `formatDateTime` → `10 Des 2026, 14.05`; selalu konversi ke `estates.timezone`.
- Periode tagihan: `Desember 2026`.
- Nomor rumah: `units.label` (mis. `C-12`).

### 6.5 Penamaan
- File komponen `PascalCase.tsx`; hook `useXxx.ts`; util `camelCase.ts`.
- Tabel `snake_case` jamak; kolom `snake_case`; enum type `snake_case` tunggal; RPC `verb_noun` (`approve_payment`).
- Edge Function `kebab-case`.

## 7. Supabase

### 7.1 Lingkungan
| Env | Supabase | Frontend | Catatan |
|---|---|---|---|
| local | `supabase start` (Docker) | `vite dev` | seed otomatis |
| staging | project `satupagar-staging` (Free/Pro) | `staging.<domain>` | data dummy; APK flavor `staging` |
| production | project `satupagar-prod` (**Pro**, region **ap-southeast-1 Singapore**) | `<domain>` | PITR, backup |

### 7.2 Migrations
- Satu perubahan skema = satu file migration baru. Tidak pernah edit migration yang sudah di-merge.
- Urutan migration awal disarankan: `extensions` → `enums` → `core (estates…units)` → `identity (profiles, roles, residents…)` → `private helpers` → `rls core` → modul per modul (tabel + indeks + RLS + RPC dalam satu migration per modul).
- Setelah migration: `supabase gen types typescript --local > src/lib/database.types.ts`.

### 7.3 Extensions
`pgcrypto`, `pg_cron`, `pg_net`, `btree_gist`, `unaccent`, `pg_trgm`, `supabase_vault` (sudah aktif di Supabase), `pgtap` (test).

### 7.4 Auth
- Email + password, konfirmasi email aktif. Password minimal 8 karakter, **leaked password protection** aktif (HaveIBeenPwned).
- MFA TOTP aktif. Pengurus wajib `aal2` (lihat `05-security.md`).
- **Custom Access Token Hook** (`private.custom_access_token_hook`) menambahkan klaim ke JWT: `estate_id`, `roles` (array teks), `rt_scopes` (array `rt_id` untuk ketua_rt), `household_id`, `unit_ids`. Klaim dipakai RLS demi performa. **Perubahan peran → panggil `auth.refreshSession()` di klien** (dan fungsi pengubah peran mencatat `profiles.claims_version` untuk memaksa refresh; lihat `05-security.md` §3.3).
- SMTP kustom (mis. Resend/Brevo) untuk email auth berbahasa Indonesia; templat email di `supabase/templates/`.

### 7.5 Storage buckets (semua **privat**)
| Bucket | Isi | Batas | Path |
|---|---|---|---|
| `payment-proofs` | bukti transfer | 5 MB, jpg/png/webp/pdf | `{estate_id}/{unit_id}/{payment_id}/{uuid}.{ext}` |
| `report-photos` | foto laporan (foto tiket dan fasilitas ada di `media`: `{estate_id}/tickets/{ticket_id}/…`, `{estate_id}/facilities/{id}/…`) | 2 MB, jpg/png/webp | `{estate_id}/{report_id}/{uuid}.{ext}` |
| `announcement-files` | lampiran pengumuman | 10 MB, img/pdf | `{estate_id}/{announcement_id}/{uuid}.{ext}` |
| `documents` | dokumen | 20 MB, pdf/docx/xlsx/img | `{estate_id}/{document_id}/v{version}/{uuid}.{ext}` |
| `media` | foto aset, UMKM, poster kegiatan, logo, avatar | 2 MB, img | `{estate_id}/{module}/{entity_id}/{uuid}.{ext}` |
| `security-attendance` | selfie absen, foto tamu | 1 MB, jpg/webp | `{estate_id}/{yyyy-mm}/{uuid}.jpg` |

Akses selalu via **signed URL** (60–300 detik), dibuat setelah RLS lolos. Gambar `media` UMKM/aset boleh cache 1 jam (signed URL 3600 s).

### 7.6 Realtime
- Channel Postgres Changes (dengan RLS) untuk: `panic_events` (filter `estate_id`), `visitor_logs` (filter status menunggu), `notifications` (filter `user_id`).
- Jangan berlangganan tabel besar tanpa filter.

## 8. Capacitor / APK

> **Digantikan D69 untuk APK.** Aplikasi Android sekarang direncanakan dengan Flutter; lihat [`docs-mobile/02-arsitektur-mobile.md`](../docs-mobile/02-arsitektur-mobile.md) dan, untuk kanal notifikasi yang kini semuanya bergetar dengan ID berversi, [`docs-mobile/09-push-notifikasi-dan-getar.md`](../docs-mobile/09-push-notifikasi-dan-getar.md). Isi bagian ini disimpan sebagai riwayat; kebutuhan alarm (full-screen intent, `USAGE_ALARM`, data message prioritas tinggi) tetap berlaku.

- `appId`: `id.satupagar.app` (ganti sesuai domain), `appName`: SatuPagar.
- Build: `vite build && npx cap sync android` → Android Studio/Gradle `assembleRelease`, signing key disimpan aman (bukan di repo).
- **Kanal notifikasi Android** (dibuat saat start aplikasi via `@capacitor/push-notifications` `createChannel`):
  | id | nama | importance | suara | getar |
  |---|---|---|---|---|
  | `panic` | Darurat | 5 (MAX) | `res/raw/siren.wav` (loop via notifikasi berulang) | pola panjang |
  | `security` | Tamu & keamanan | 4 (HIGH) | default | ya |
  | `billing` | Tagihan | 3 (DEFAULT) | default | — |
  | `general` | Info & kegiatan | 3 | default | — |
- **Alarm layar penuh security**: butuh native kecil (Kotlin) — `FirebaseMessagingService` kustom yang, untuk pesan `type=panic` + akun security, menampilkan notifikasi dengan `setFullScreenIntent` membuka `PanicAlertActivity` (atau MainActivity dengan route `/security/panic/{id}`) dan memutar suara alarm via `AudioAttributes.USAGE_ALARM` (berbunyi walau mode senyap, tidak tembus DND kecuali izin "Do Not Disturb access" diberikan).
  - Android 14+: pemberian otomatis `USE_FULL_SCREEN_INTENT` di Google Play terbatas pada kategori panggilan/alarm. Periksa izin pada perangkat dan gunakan pengaturan sistem untuk meminta persetujuan petugas. Selesaikan [uji perangkat T2.01](spikes/T2.01-panic-alarm.md) sebelum mengaktifkan alarm layar penuh di APK. Jalur web menggunakan notifikasi di aplikasi dan nomor telepon Pos Security.
  - Saat onboarding akun security di APK: minta izin notifikasi, abaikan optimasi baterai (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` — tampilkan alasan), full-screen intent, dan (opsional) akses DND.
- Pesan FCM panic menggunakan **data message** prioritas `high` dengan TTL 120 detik agar service native dapat menanganinya ketika WebView tidak berjalan. Pengiriman bergantung pada kondisi perangkat dan jaringan. Force Stop mengharuskan petugas membuka kembali aplikasi.
- Deep link: `https://<domain>/g/*` dan `/verifikasi/*` dibuka di browser; skema `satupagar://` untuk rute dalam aplikasi dari notifikasi.

## 9. PWA
- `vite-plugin-pwa` mode `generateSW`, `registerType: 'prompt'` (toast "Versi baru tersedia — Muat ulang").
- Precache shell; runtime cache: `StaleWhileRevalidate` untuk gambar media; `NetworkFirst` (timeout 3 s) untuk GET REST Supabase tagihan/pengumuman; **tidak** meng-cache endpoint auth, RPC tulis, atau signed URL bukti bayar.
- Manifest: nama, ikon maskable 192/512, `theme_color` = primary-700, `background_color` = bg.

## 10. Strategi Testing

| Lapisan | Alat | Minimum |
|---|---|---|
| **RLS & RPC** | pgTAP (`supabase test db`) | Setiap tabel: test akses per peran (boleh & tidak boleh), terutama lintas RT & lintas estate. Setiap RPC: jalur sukses + setiap error yang didokumentasikan |
| Unit | Vitest | util format, zod schemas, kalkulasi (alokasi pembayaran, status kepatuhan) |
| Komponen | Vitest + Testing Library + MSW | form utama, StatusBadge, PanicButton (tahan 3 s & alternatif klik) |
| E2E | Playwright (Chromium + mobile emulasi Pixel 7) terhadap Supabase lokal | alur kritis: daftar→verifikasi, bayar→verifikasi→kuitansi, panic→ack, tamu QR→check-in, voting |
| A11y | `@axe-core/playwright` di setiap E2E + `eslint-plugin-jsx-a11y` | 0 pelanggaran `serious`/`critical` |
| Manual | Checklist `03-design-system.md` §9.3 + TalkBack di APK | per fase |

Factories data uji di `src/test/factories.ts` dan `supabase/tests/_helpers.sql` (fungsi `tests.create_user(role, rt)`, `tests.authenticate_as(user_id)`).

## 11. CI/CD (GitHub Actions)

1. **PR**: install → lint → typecheck → unit/komponen → `supabase start` → `supabase db reset` → `supabase test db` (pgTAP) → build → Playwright + axe.
2. **Merge ke `main`**: deploy staging (migrations `supabase db push` ke staging, functions deploy, Cloudflare Pages preview → staging).
3. **Tag `vX.Y.Z`**: deploy production (manual approval), build APK release (artefak), upload Sentry sourcemaps.

## 12. Variabel Lingkungan

| Nama | Di mana | Rahasia? |
|---|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | frontend | tidak (anon key publik) |
| `VITE_FIREBASE_*` (config web + `VAPID_KEY`) | frontend | tidak |
| `VITE_SENTRY_DSN`, `VITE_APP_ENV` | frontend | tidak |
| `VITE_BASE_DOMAIN` (default `satupagar.web.id`) | frontend | tidak |
| `VITE_DEFAULT_ESTATE_SLUG` (opsional; hanya untuk host `localhost`/IP) | frontend | tidak |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions (otomatis) | **ya** |
| `FCM_SERVICE_ACCOUNT_JSON` | Edge Functions secret | **ya** |
| `PUBLIC_BASE_DOMAIN` (mis. `satupagar.web.id`) | Edge Functions | tidak |
| `PUBLIC_SITE_URL` (cadangan satu-origin: staging/lokal) | Edge Functions | tidak |
| `MIDTRANS_SERVER_KEY` / `XENDIT_*` (Fase 5) | Edge Functions secret | **ya** |
| Kunci enkripsi NIK `identity_encryption_key`, `identity_hmac_key` | **Supabase Vault** (bukan env) | **ya** |
| Secret internal cron→function `INTERNAL_FUNCTION_SECRET` | Vault + Edge Function secret | **ya** |

## 13. Observabilitas
- Sentry frontend & APK (tanpa PII: `sendDefaultPii: false`, scrub field `nik`, `phone`).
- Edge Functions: log terstruktur JSON `{fn, estate_id, event, ms}`; tanpa PII.
- Tabel `job_runs` (lihat skema) mencatat setiap eksekusi cron: nama, mulai, selesai, status, jumlah baris. Dasbor super_admin menampilkan cron gagal.
- Alert: kegagalan `panic-dispatch` → notifikasi ke super_admin + email.
