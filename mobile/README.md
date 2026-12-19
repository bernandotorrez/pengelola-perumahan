# SatuPagar Mobile (Flutter, Android)

Aplikasi Android SatuPagar. Rencana lengkap: [`docs-mobile/`](../docs-mobile/README.md). Backend: Supabase yang sama dengan web, plus Worker Cloudflare [`workers/edge`](../workers/edge/README.md).

## Menjalankan

Butuh Flutter stable, JDK 17, dan Android SDK (belum ada di semua mesin; `flutter doctor` menunjukkan yang kurang).

Salin `env/example.json` ke `env/staging.json` dan isi `SUPABASE_ANON_KEY` (anon key proyek **staging**; file ini tidak masuk git). Emulator Android memakai `10.0.2.2` untuk menjangkau `localhost` komputer.

```bash
flutter pub get
```

```bash
flutter run --flavor staging -t lib/main_staging.dart --dart-define-from-file=env/staging.json
```

Tanpa `--dart-define-from-file` aplikasi menampilkan layar "Aplikasi belum dikonfigurasi", bukan layar kosong.

## Perintah harian

```bash
flutter analyze
```

```bash
flutter test
```

```bash
dart format lib test tool
```

Setelah mengubah `lib/l10n/app_id.arb`: `flutter gen-l10n`.

## Push notifikasi

Push butuh `google-services.json` per flavor dari proyek Firebase (👤 TM1.01), diletakkan di `android/app/src/staging/` dan `android/app/src/prod/`. File itu tidak di-commit. Tanpa file itu aplikasi tetap berjalan dan layar Pengaturan Notifikasi menyebut bahwa push belum dikonfigurasi.

Suara alarm darurat dibuat oleh `dart run tool/generate_siren.dart` ke `android/app/src/main/res/raw/siren.wav`. Ini suara sementara buatan program. Mengganti suara setelah kanal `panic_v1` ada di HP pengguna butuh ID kanal baru (`panic_v2`), jadi putuskan suara final sebelum rilis pertama.

## Rilis

Tanda tangan rilis dibaca dari `android/key.properties` (tidak di-commit; `storeFile`, `storePassword`, `keyAlias`, `keyPassword`). Tanpa file itu build rilis memakai kunci debug. Kirim ke Play sebagai App Bundle; jangan memakai `--split-per-abi` untuk APK yang dipasang langsung, karena Flutter menambah angka ABI ke `versionCode` dan pengecekan versi minimum akan salah.

## Struktur

```
lib/
  main_staging.dart, main_prod.dart   entry per flavor
  app/        bootstrap, router, resident_shell (navigasi bawah), redirect (aturan navigasi murni), providers, tema
  core/       config + Edge client, notifikasi (kanal, push, alarm panic), format, error, sesi
  features/   auth, home (beranda, Lainnya), billing (tagihan), startup (versi/pemeliharaan), settings
  l10n/       app_id.arb -> AppLocalizations
test/         unit + widget; channels_contract_test membaca workers/edge/src/channels.ts
```
