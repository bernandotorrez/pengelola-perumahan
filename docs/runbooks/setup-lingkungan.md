# Runbook — Setup Lingkungan Staging & Produksi

> Langkah bertanda 👤 **harus dilakukan pemilik akun (pengurus)** — AI Agent tidak membuat akun, tidak menyetujui syarat layanan, dan tidak memasukkan kredensial. Rujukan: `docs/02-arsitektur.md` §7, §11, §12; tugas T0.14 dan T1.31.

## A. Akun yang diperlukan (👤)
| Layanan | Untuk | Paket |
|---|---|---|
| GitHub (organisasi) | repo, CI | Free |
| Supabase | database, auth, storage, functions | Staging: Free; Produksi: **Pro** (+ PITR add-on disarankan) |
| Cloudflare | Pages (hosting web), R2 (backup) | Free |
| Firebase (Google) | Cloud Messaging (push) | Spark (gratis) |
| Sentry | pemantauan error | Developer (gratis) |
| Penyedia SMTP (Resend/Brevo) | email auth berbahasa Indonesia | Free tier |
| Google Play Console (opsional, Fase 2) | distribusi APK | biaya pendaftaran sekali |
| Domain | mis. `satupagar.id` | tahunan |

## B. Staging
1. 👤 Supabase: buat project `satupagar-staging`, region **Southeast Asia (Singapore)**; simpan *project ref* & *database password* di pengelola rahasia.
2. 👤 Supabase → Authentication → Hooks: aktifkan **Custom Access Token** → `private.custom_access_token_hook` (setelah migration pertama di-push).
3. 👤 Supabase → Authentication → Providers: Email aktif, konfirmasi email aktif, *leaked password protection* aktif; MFA TOTP aktif; SMTP kustom diisi.
4. 👤 Cloudflare Pages: buat project `satupagar-staging` (direct upload); buat API token dengan izin Pages:Edit.
5. 👤 Sentry: project `satupagar-web` (React); salin DSN.
6. 👤 GitHub → Settings → Secrets: `SUPABASE_ACCESS_TOKEN`, `STAGING_REF`, `STAGING_DB_PASSWORD`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL_STAGING`, `VITE_SUPABASE_ANON_KEY_STAGING`, `VITE_SENTRY_DSN`.
7. 👤 Secret Edge Functions staging: isi `PUBLIC_SITE_URL` dengan URL staging yang diizinkan di Auth redirect, termasuk jalur `/atur-sandi`.
8. Agent/developer: workflow `deploy-staging` berjalan pada push ke `main` (migration → functions → build → Pages).
9. 👤 Buat akun uji staging (email pribadi pengurus atau alias) — **bukan** data warga asli.

## C. Produksi (T1.31)
1. 👤 Project `satupagar-prod` (Pro, Singapore), PITR aktif, *Network restrictions* untuk akses database langsung (hanya IP tepercaya), MFA wajib untuk semua anggota organisasi Supabase, maksimal 2 anggota.
2. 👤 Vault: buat `identity_encryption_key` & `identity_hmac_key` (lihat `rotasi-kunci.md` langkah 2, tanpa sufiks versi), simpan salinan di pengelola rahasia.
3. 👤 Secret Edge Functions: `FCM_SERVICE_ACCOUNT_JSON`, `INTERNAL_FUNCTION_SECRET` (acak 32 byte; juga disimpan di Vault untuk pg_net), `PUBLIC_SITE_URL`.
4. 👤 Domain → Cloudflare Pages produksi; `_headers` aktif; HTTPS otomatis.
5. 👤 Buat environment GitHub `production` dan isi secret `SUPABASE_ACCESS_TOKEN`, `PROD_REF`, `PROD_DB_PASSWORD`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL_PROD`, `VITE_SUPABASE_ANON_KEY_PROD`, dan `VITE_SENTRY_DSN`. Siapkan proyek Pages `satupagar-prod`. Atur reviewer environment jika paket GitHub mendukungnya. Jika memakai runner Linux dengan IP keluar tepercaya, isi variabel repo `PROD_DEPLOY_RUNNER` dengan label runner tersebut dan masukkan IP-nya ke *Network restrictions* Supabase. IP runner GitHub standar dapat berubah. Sesudah CI hijau dan tag `vX.Y.Z` dibuat dari `main`, jalankan workflow **Deploy Production** secara manual dengan tag tersebut. [Pengaturan environment GitHub](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments). [Koneksi jaringan runner GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#ip-addresses).
6. 👤 Setelah migrasi berhasil, aktifkan **Custom Access Token Hook** `private.custom_access_token_hook` di Supabase Auth. Aktifkan konfirmasi email, perlindungan sandi bocor, dan MFA TOTP. Atur Site URL ke origin produksi dan izinkan redirect `/masuk` dan `/atur-sandi` di origin itu. Konfigurasikan SMTP kustom dan pasang [templat email Indonesia](../../supabase/templates/). Uji pengiriman email konfirmasi dan pemulihan sandi dengan akun uji pengurus. [Pengaturan SMTP Supabase](https://supabase.com/docs/guides/auth/auth-smtp).
7. 👤 Siapkan layanan koneksi `psql` yang menunjuk ke database produksi. Seed perumahan dan pengaturan awal dari root repo.

   ```sh
   PGSERVICE=satupagar-prod psql -X \
     -v estate_name='Perumahan KIR 2' -v estate_slug=kir2 -v estate_short_code=KIR2 \
     -f scripts/seed-estate.sql
   ```

   Skrip memasang kategori kas dan folder dokumen yang dipakai Fase 1. Buat dan konfirmasi akun Auth pengurus TI, lalu jalankan `PGSERVICE=satupagar-prod node scripts/bootstrap-admin.ts kir2 <email-pengurus>` dengan Node.js 24. Setelah pengurus mengaktifkan MFA, gunakan menu **Struktur & Rumah** untuk impor CSV dan lengkapi tarif IPL dari bendahara serta rekening tujuan.
8. 👤 Konfigurasikan salinan mingguan dan uji restore sebelum go-live. [Runbook backup dan restore](restore-backup.md).
9. 👤 Cetak lembar kode undangan per rumah (fitur T1.02) dan bagikan lewat Ketua RT.

Untuk retensi foto tamu Fase 2, simpan URL API proyek Supabase dalam Vault dengan nama `supabase_project_url`. Gunakan nilai `internal_function_secret` di Vault yang sama dengan `INTERNAL_FUNCTION_SECRET` di Edge Functions. Job `visitor_photo_retention` mencoba ulang penghapusan foto yang masih ada di antrean setiap hari.

Retensi foto absensi security (6 bulan, T4.07) memakai **dua secret Vault yang sama** (`supabase_project_url`, `internal_function_secret`) dan tidak butuh secret baru. Deploy Edge Function `attendance-retention` (`supabase functions deploy attendance-retention --no-verify-jwt`; `verify_jwt=false` sudah ada di `supabase/config.jsonc`) dengan secret fungsi `INTERNAL_FUNCTION_SECRET` yang sama. Cron `attendance_photo_retirement` (03:15 WIB) mengosongkan path dan mengantre; `attendance_photo_retention` (03:50 WIB) memanggil fungsi hanya bila antrean berisi dan kedua secret ada. Bila secret belum diisi, antrean menumpuk (foto tetap tidak terbaca) sampai secret ada.

Peringatan "login dari perangkat baru" memakai cron `login_device_scan` (tiap 5 menit) yang hanya membaca `auth.sessions`; tidak ada secret atau pengaturan tambahan. Pastikan ekstensi `pg_cron` aktif di proyek hosted.

## D. Notifikasi push web (T2.03) 👤

Kode web push mati sendiri selama variabel `VITE_FIREBASE_*` kosong. Halaman Notifikasi → Preferensi menampilkan "belum dikonfigurasi" dan paket `firebase` tidak pernah diunduh. Pengiriman server (`send-push`) memakai FCM HTTP v1 dengan service account; cron `push_dispatch` (tiap menit) memanggilnya hanya bila Vault berisi `supabase_project_url` dan `internal_function_secret`.

1. 👤 Firebase console (akun Google milik pengurus): buat proyek `satupagar` (Spark). Matikan Google Analytics bila tidak perlu.
2. 👤 Project settings → General → Your apps → tambah aplikasi **Web**. Salin nilai `apiKey`, `authDomain`, `projectId`, `messagingSenderId`, `appId`.
3. 👤 Project settings → Cloud Messaging → Web configuration → **Web Push certificates** → Generate key pair. Salin *Key pair* publik sebagai VAPID key.
4. 👤 Project settings → Service accounts → **Generate new private key** (berkas JSON). Simpan JSON itu hanya sebagai secret Edge Functions `FCM_SERVICE_ACCOUNT_JSON` (`supabase secrets set FCM_SERVICE_ACCOUNT_JSON="$(cat berkas.json)"`). Jangan commit, jangan tempel di chat atau tiket.
5. 👤 Isi variabel build frontend (GitHub environment staging/production, bukan Edge Function):

   | Variabel | Nilai |
   |---|---|
   | `VITE_FIREBASE_API_KEY` | `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | `authDomain` (opsional) |
   | `VITE_FIREBASE_PROJECT_ID` | `projectId` |
   | `VITE_FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
   | `VITE_FIREBASE_APP_ID` | `appId` |
   | `VITE_FIREBASE_VAPID_KEY` | VAPID key publik |

   Nilai ini aman berada di bundel klien (bukan rahasia); `FCM_SERVICE_ACCOUNT_JSON` tidak pernah boleh berada di sana.
6. 👤 Pastikan `_headers` mengizinkan `connect-src` ke `https://fcmregistrations.googleapis.com` dan `https://firebaseinstallations.googleapis.com` (sudah ada di CSP `docs/05-security.md` §8).
7. 👤 Bangun ulang dan terapkan frontend. Di browser yang mendukung push, buka Notifikasi → Preferensi → **Aktifkan push di perangkat ini**. Baris baru muncul di tabel `device_tokens` lewat RPC `register_device_token`. iOS hanya mendukung push untuk PWA yang sudah ditambahkan ke Layar Utama (iOS 16.4+).
8. Developer: pengiriman nyata memerlukan `send-push` memanggil FCM HTTP v1 memakai `FCM_SERVICE_ACCOUNT_JSON`; saat ini fungsi hanya menandai notifikasi tanpa mengirim.

8. 👤 Agar pengiriman berjalan di server (staging/produksi):
   - Secret Edge Function: `supabase secrets set FCM_SERVICE_ACCOUNT_JSON="$(cat berkas.json)" INTERNAL_FUNCTION_SECRET=<acak 32 byte>`.
   - Vault (SQL editor): `select vault.create_secret('https://<ref>.supabase.co', 'supabase_project_url');` dan `select vault.create_secret('<nilai INTERNAL_FUNCTION_SECRET yang sama>', 'internal_function_secret');`.
   - Uji lokal: `supabase functions serve --env-file <berkas env berisi dua variabel di atas>`, lalu `curl -X POST http://127.0.0.1:54321/functions/v1/send-push -H "x-internal-secret: <nilai>" -d '{}'`. Kolom `notifications.push_error` mencatat sebab gagal (`no_device_tokens`, `fcm_not_configured`, `fcm.token_*`, `fcm_404_unregistered`, dst.); token mati otomatis dinonaktifkan.
