# 02 — Arsitektur Mobile & Backend Tanpa VPS

Dokumen induk: [`docs/02-arsitektur.md`](../docs/02-arsitektur.md). Prinsip §1 di sana tetap berlaku: **database adalah penjaga keamanan**, operasi atomik = RPC, operasi butuh rahasia = Edge Function, pekerjaan terjadwal = pg_cron.

## 1. Di mana backend-nya? (perbandingan)

| | Pilihan | Biaya bulanan kira-kira | Kelebihan | Kekurangan | Status |
|---|---|---|---|---|---|
| A | **Supabase langsung + Worker TypeScript tipis di Cloudflare** | Supabase (yang sudah dipakai web) + Workers gratis (atau $5 bila butuh lebih) | Tanpa server untuk dirawat; RLS/RPC yang sama dengan web; push sudah ada | Worker dibatasi 10 ms CPU/request di paket gratis (cukup untuk 2 rute v1) | ✅ **Dipilih (M02, M03)** |
| B | Supabase + Worker **Go** (WebAssembly, `syumai/workers-go`) | sama | Bahasa Go | Bukan bahasa resmi Workers, library satu pengelola, bundel WASM besar, tanda tangan RSA di WASM rawan melewati batas CPU, referensi sedikit | ❌ Dibatalkan (M03) |
| C | Backend Go penuh di **Cloudflare Containers** | Wajib Workers Paid ($5) + pemakaian CPU/memori | Go biasa dalam Docker | Masih harus menulis ulang/menduplikasi logika yang sudah ada di RPC; tidak ada di paket gratis | ❌ Tidak perlu |
| D | Backend Go/Node di **VPS** | Rp 50–150 rb + waktu merawat | Kendali penuh | Patch OS, TLS, backup, monitoring, keamanan jadi tanggung jawab sendiri; logika dobel | ❌ Tidak perlu |
| E | Hanya Supabase, tanpa Worker | Tidak ada tambahan | Paling sederhana | Cek versi APK sebelum login perlu tabel publik baru; push uji perlu Edge Function baru | ⚪ Alternatif sah bila Cloudflare tidak diinginkan |

**Kenapa A:** semua otorisasi data sudah ditegakkan Postgres (RLS + RPC `security definer`). Menaruh server lain di tengah hanya menambah tempat bocor dan logika dobel. Worker dipakai hanya untuk hal kecil yang memang lebih enak di edge: konfigurasi aplikasi publik yang di-cache, dan push uji yang butuh rahasia FCM.

**Cloudflare Pages** tetap untuk web React (D28). Untuk mobile, Pages menyajikan:
- `/.well-known/assetlinks.json` di setiap host perumahan, agar App Links (`/atur-sandi`, `/undangan/…`, `/g/…` bila diinginkan) membuka aplikasi.
- Halaman unduh / tautan Play Store.

## 2. Diagram

```mermaid
flowchart LR
  subgraph Android["HP Android"]
    APP[Aplikasi Flutter<br/>supabase_flutter + firebase_messaging]
    CH[[Kanal notifikasi<br/>panic_v1 / security_v1 / billing_v1 / general_v1]]
  end
  subgraph CF["Cloudflare"]
    EDGE[Worker satupagar-edge<br/>TypeScript]
    KV[(KV EDGE_KV<br/>cache token FCM, rate limit)]
    PAGES[Pages: web React<br/>+ assetlinks.json]
  end
  subgraph SB["Supabase (sudah ada)"]
    AUTH[Auth + JWT klaim]
    PG[(Postgres<br/>RLS + RPC + trigger)]
    ST[Storage privat]
    RT[Realtime]
    EF[Edge Functions<br/>send-push, ...]
    CRON[pg_cron + pg_net]
  end
  FCM[Firebase Cloud Messaging]

  APP -->|REST/RPC + JWT| PG
  APP --> AUTH
  APP -->|signed URL| ST
  APP <-->|websocket| RT
  APP -->|invoke| EF
  APP -->|GET /v1/app/config<br/>POST /v1/push/test| EDGE
  EDGE -->|JWT pengguna + anon key| AUTH
  EDGE -->|PostgREST: token milik sendiri| PG
  EDGE <--> KV
  EDGE --> FCM
  CRON --> EF
  EF --> FCM
  FCM --> CH --> APP
  PAGES -. App Links .-> APP
```

Yang **tidak** berubah: tabel, RLS, RPC, Edge Functions, cron, Realtime. Yang **berubah kecil** di backend: payload FCM (`_shared/fcm.ts`) menambahkan `android.notification.channel_id` dan alarm panic data-only untuk token Android (M08, tugas TM1.05).

## 3. Stack Flutter

| Area | Pilihan |
|---|---|
| Bahasa & SDK | Flutter stable terbaru saat TM0.01, Dart null-safety, `analysis_options.yaml` ketat (`flutter_lints` + `strict-casts`, `strict-raw-types`) |
| Target | Android `minSdk 26`; `targetSdk`/`compileSdk` sesuai syarat Play; Kotlin + Gradle Kotlin DSL |
| Arsitektur | Per fitur (`features/<modul>/{data,domain,presentation}`), Riverpod untuk state & DI, repository memanggil Supabase |
| Routing | `go_router` dengan `redirect` (cermin `beforeLoad` web): sesi, `aal`, peran, perumahan aktif |
| Data | `supabase_flutter`; cache baca ringan di `drift` (SQLite) untuk tagihan/pengumuman/kartu tamu (NFRM-04) |
| Model | `freezed` + `json_serializable`; tipe baris dibuat dari skema (lihat `04` §3) |

## 4. Dependensi yang diizinkan

| Kebutuhan | Paket |
|---|---|
| Backend | `supabase_flutter` |
| Push | `firebase_core`, `firebase_messaging`, `flutter_local_notifications` |
| State/DI | `flutter_riverpod`, `riverpod_annotation`, `riverpod_generator` (dev) |
| Routing | `go_router` |
| Model | `freezed`, `freezed_annotation`, `json_serializable`, `json_annotation`, `build_runner` (dev) |
| Penyimpanan | `flutter_secure_storage` (sesi), `shared_preferences` (preferensi non-rahasia, penanda perangkat security), `drift` + `sqlite3_flutter_libs` (cache offline, belum dipasang: TM2.02) |
| i18n & format | `flutter_localizations`, `intl` (`id_ID`). Zona waktu: tiga zona Indonesia tanpa DST dipetakan ke offset tetap (`core/format/format.dart`), jadi paket `timezone` tidak dipakai |
| UI | `lucide_icons_flutter` (ikon Lucide, D37), font Plus Jakarta Sans dibundel sebagai aset (bukan unduh saat jalan) |
| Kamera & QR | `mobile_scanner` (pindai), `qr_flutter` (tampil QR), `image_picker`, `flutter_image_compress` |
| Perangkat | `geolocator` (panic & absen), `permission_handler`, `url_launcher` (telepon, WhatsApp), `share_plus`, `package_info_plus`, `local_auth` (opsional), `connectivity_plus` |
| Media | `video_player` (HLS CCTV, D58) atau `webview_flutter` untuk mode embed (D57) |
| Grafik | `fl_chart` (ringkasan kas & kepatuhan; selalu dengan tabel alternatif) |
| Observabilitas | `sentry_flutter` |
| Test | `flutter_test`, `mocktail`, `integration_test`, `patrol` (izin & notifikasi di perangkat) |

Tambah paket di luar daftar = catat alasan di PR (aturan 7 README).

**Sudah terpasang (TM0.01):** `supabase_flutter`, `firebase_core`, `firebase_messaging`, `flutter_local_notifications`, `flutter_riverpod`, `go_router`, `flutter_secure_storage`, `intl`, `flutter_localizations`, `package_info_plus`, `http`, `url_launcher`, `shared_preferences`, `lucide_icons_flutter`, dan `mocktail` (dev). Sisanya dipasang saat fitur yang memakainya dikerjakan. Karena itu state memakai provider Riverpod biasa dan model ditulis tangan sampai `freezed`/`build_runner` benar-benar dibutuhkan.

## 5. Struktur folder

Proyek Flutter di root repo pada folder `mobile/` (monorepo dengan web, Supabase, dan Worker):

```
mobile/
├─ android/
│  └─ app/src/main/
│     ├─ AndroidManifest.xml        # izin, meta default channel, App Links, showWhenLocked
│     ├─ res/raw/siren.wav           # suara alarm panic (dibuat tool/generate_siren.dart)
│     └─ kotlin/id/satupagar/app/    # MainActivity (+ helper native kecil bila perlu, lihat dok 09 §7)
├─ assets/fonts/PlusJakartaSans*.ttf
├─ lib/
│  ├─ main_staging.dart / main_prod.dart   # entry per flavor
│  ├─ app/              # App, router, theme, providers global
│  ├─ core/
│  │  ├─ config/        # AppConfig (env per flavor), EdgeClient (/v1/app/config, /v1/push/test)
│  │  ├─ supabase/      # client, error mapper (kode P0001 → kunci l10n), keyset pagination
│  │  ├─ notifications/ # channels.dart, push_service.dart, background_handler.dart, panic_alarm.dart
│  │  ├─ format/        # formatRupiah, formatDate (id-ID, zona estate)
│  │  ├─ security/      # secure storage, app lock, FLAG_SECURE helper
│  │  └─ widgets/       # SPButton, SPCard, StatusBadge, Money, EmptyState, PanicButton, ...
│  ├─ features/
│  │  ├─ auth/  home/  billing/  receipts/  announcements/  events/  household/
│  │  ├─ visitors/  panic/  security/  reports/  assets/  umkm/  polls/  cctv/
│  │  ├─ notifications/  settings/  admin_quick/   # verifikasi bayar, persetujuan, verifikasi KK
│  └─ l10n/app_id.arb
├─ test/  integration_test/
└─ pubspec.yaml
```

## 6. Konvensi

### 6.1 Data
- Semua akses Supabase lewat `features/<modul>/data/<modul>_repository.dart`; fungsi melempar `AppException(code, messageKey)`.
- Pemetaan error sama dengan web (`docs/02` §6.3): `42501` → `errors.forbidden`, `23505` → `errors.duplicate`, `P0001` → `message` adalah kunci l10n (mis. `billing.already_pending`).
- Daftar besar: paginasi keyset (`created_at, id`) atau RPC berhalaman (D47); default 20, maks 100.
- RPC dengan `p_client_request_id` (`submit_payment`, `trigger_panic`, `cast_vote`, `create_visitor_pass`): buat UUID v4 sekali per aksi dan kirim ulang yang sama saat retry.
- Realtime hanya untuk `panic:{estate_id}`, `visitors:{estate_id}`, `notifications:{user_id}` (`docs/07` §6); berhenti berlangganan saat layar ditutup/aplikasi ke latar belakang.

### 6.2 Format
- Rupiah: `NumberFormat.currency(locale: 'id_ID', symbol: 'Rp ', decimalDigits: 0)` → `Rp 150.000`.
- Tanggal: `10 Des 2026`, jam `14.05`, selalu dari UTC ke `estates.timezone` (bawaan `Asia/Jakarta`).
- Nominal di Dart memakai `int` (64-bit di Android), tidak pernah `double`.

### 6.3 Penamaan
- File `snake_case.dart`; kelas `PascalCase`; provider `xxxProvider`; rute go_router sama dengan path web (`/tagihan`, `/security/panic/:id`) agar `data.link` dari notifikasi langsung cocok.

## 7. Flavor & lingkungan

| Flavor | `applicationId` | Supabase | Firebase | Edge |
|---|---|---|---|---|
| `staging` | `id.satupagar.app.staging` | `satupagar-staging` | proyek Firebase uji | `satupagar-edge-staging` |
| `prod` | `id.satupagar.app` | `satupagar-prod` | proyek Firebase produksi | `satupagar-edge` |

Konfigurasi klien lewat `--dart-define-from-file=env/<flavor>.json` (tidak di-commit; contoh `env/example.json` di-commit):

| Kunci | Rahasia? |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | tidak (anon key publik) |
| `EDGE_BASE_URL` | tidak |
| `SENTRY_DSN`, `APP_ENV` | tidak |

`google-services.json` per flavor di `android/app/src/<flavor>/` (berisi konfigurasi klien, bukan rahasia server; tetap tidak di-commit untuk prod agar mudah dirotasi). Kunci signing rilis dan `FCM_SERVICE_ACCOUNT_JSON` **tidak pernah** di repo atau di APK.

## 8. Testing

| Lapisan | Alat | Minimum |
|---|---|---|
| Unit | `flutter_test` | format, validator form, pemetaan error, router redirect, pemetaan kategori → kanal |
| Widget | `flutter_test` + `mocktail` | PanicButton (tahan 3 s + alternatif ketuk), form bayar, StatusBadge, semantics label |
| Integrasi | `integration_test` / `patrol` terhadap Supabase lokal | login → tagihan → bayar; tamu buat → scan; panic kirim → ack |
| RLS/RPC | pgTAP (sudah ada, `supabase test db`) | tidak berubah; tambah test bila ada RPC baru |
| Worker | Vitest (`workers/edge/src/*.test.ts`) | ikut `pnpm test` root |
| Perangkat | matriks dok 09 §8 | Android 10/13/14/15 + minimal 1 Xiaomi/Oppo/Vivo |
| A11y | TalkBack manual + `flutter_test` `meetsGuideline` (tap target, label, kontras) | per fase |

## 9. CI/CD (GitHub Actions, tambahan)

1. **PR yang menyentuh `mobile/`**: `flutter pub get` → `dart format --set-exit-if-changed` → `flutter analyze` → `flutter test` → build `appbundle --flavor staging` (artefak).
2. **PR yang menyentuh `workers/edge/`**: tercakup `pnpm lint` + `pnpm test` root; tambah langkah `pnpm --dir workers/edge typecheck`.
3. **Merge ke `main`**: `wrangler deploy --env staging` (token API Cloudflare di secret GitHub); AAB staging ke Play internal testing (opsional, lewat Fastlane/Gradle Play Publisher).
4. **Tag `mobile-vX.Y.Z`**: AAB prod (signing dari secret), unggah simbol Sentry, rilis bertahap Play (persetujuan manual). Worker prod: `wrangler deploy` dengan persetujuan manual.
