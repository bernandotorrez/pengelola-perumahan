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
7. 👤 Secret Edge Functions staging: isi `PUBLIC_SITE_URL` dengan URL staging yang diizinkan di Auth redirect, termasuk jalur `/atur-sandi`. Bila staging memakai subdomain per perumahan, isi `PUBLIC_BASE_DOMAIN` (bagian E); `PUBLIC_SITE_URL` menjadi cadangan.
8. Agent/developer: workflow `deploy-staging` berjalan pada push ke `main` (migration → functions). Frontend staging dibangun dan di-deploy oleh Cloudflare Pages lewat integrasi Git (bukan GitHub Actions); lihat E.6.
9. 👤 Buat akun uji staging (email pribadi pengurus atau alias) — **bukan** data warga asli.

## C. Produksi (T1.31)
1. 👤 Project `satupagar-prod` (Pro, Singapore), PITR aktif, *Network restrictions* untuk akses database langsung (hanya IP tepercaya), MFA wajib untuk semua anggota organisasi Supabase, maksimal 2 anggota.
2. 👤 Vault: buat `identity_encryption_key` & `identity_hmac_key` (lihat `rotasi-kunci.md` langkah 2, tanpa sufiks versi), simpan salinan di pengelola rahasia.
3. 👤 Secret Edge Functions: `FCM_SERVICE_ACCOUNT_JSON`, `INTERNAL_FUNCTION_SECRET` (acak 32 byte; juga disimpan di Vault untuk pg_net), `PUBLIC_BASE_DOMAIN` (mis. `satupagar.web.id`; lihat bagian E), `PUBLIC_SITE_URL` (cadangan satu origin).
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
8. Developer: di project Supabase hosted, `service_role` tidak otomatis punya hak baca/tulis tabel `public`. Migration `20261219040100` memberi `send-push` hak per kolom pada `notifications` dan `device_tokens`; tanpa itu fungsi membalas 500 "permission denied for table notifications" dan `push_sent_at` tidak pernah terisi (cek `net._http_response`). Pengiriman nyata memerlukan `send-push` memanggil FCM HTTP v1 memakai `FCM_SERVICE_ACCOUNT_JSON`; saat ini fungsi hanya menandai notifikasi tanpa mengirim.

8. 👤 Agar pengiriman berjalan di server (staging/produksi):
   - Secret Edge Function: `supabase secrets set FCM_SERVICE_ACCOUNT_JSON="$(cat berkas.json)" INTERNAL_FUNCTION_SECRET=<acak 32 byte>`.
   - Vault (SQL editor): `select vault.create_secret('https://<ref>.supabase.co', 'supabase_project_url');` dan `select vault.create_secret('<nilai INTERNAL_FUNCTION_SECRET yang sama>', 'internal_function_secret');`.
   - Uji lokal: `supabase functions serve --env-file <berkas env berisi dua variabel di atas>`, lalu `curl -X POST http://127.0.0.1:54321/functions/v1/send-push -H "x-internal-secret: <nilai>" -d '{}'`. Kolom `notifications.push_error` mencatat sebab gagal (`no_device_tokens`, `fcm_not_configured`, `fcm.token_*`, `fcm_404_unregistered`, dst.); token mati otomatis dinonaktifkan.

## E. Multi-perumahan: subdomain dan konsol platform (T5.04) 👤

Satu proyek Supabase melayani semua perumahan. Setiap perumahan dibuka dari `https://<slug>.satupagar.web.id` (slug = `estates.slug`); domain apex `satupagar.web.id`, `www`, dan `app` tidak punya perumahan dan menjadi tuan rumah konsol platform di `/platform`. Subdomain hanya alamat; isolasi data tetap RLS per `estate_id` (D41).

### E.1 Cloudflare 👤
1. Zona `satupagar.web.id` harus ada di akun Cloudflare yang sama dengan proyek Pages produksi (`satupagar-prod`).
2. **Domain apex dan `www`**: Pages → proyek → Custom domains → *Set up a custom domain* → `satupagar.web.id` (dan `www`, mengarah ke apex). Konsol platform dibuka di `https://satupagar.web.id/platform`.
3. **Setiap perumahan** butuh hostnamenya terdaftar di Pages. Dua cara; pilih menurut yang tersedia di paket Anda (cek dokumentasi Cloudflare saat mengerjakan, karena dukungan wildcard berbeda per paket/produk dan dapat berubah):
   - *Per perumahan (selalu bisa):* Pages → Custom domains → tambahkan `kir2.satupagar.web.id`, dst. Cloudflare membuat rekaman CNAME ke `satupagar-prod.pages.dev` secara otomatis bila zona ada di akun yang sama. Lakukan langkah ini **setelah** perumahan dibuat di konsol dan **sebelum** mengirim undangan admin.
   - *Wildcard (bila paket mengizinkan):* rekaman DNS `*` (CNAME, proxied) ke `satupagar-prod.pages.dev` dan hostname wildcard `*.satupagar.web.id` pada proyek Pages (atau Worker/route yang menyajikan aset yang sama). Bila hostname wildcard tidak dapat didaftarkan di Pages, pakai cara per perumahan.
4. Sertifikat TLS: Universal SSL Cloudflare mencakup `*.satupagar.web.id` (satu tingkat subdomain). Jangan memakai slug bertingkat.
5. `public/_headers` tidak perlu diubah: `connect-src 'self'` berlaku per origin dan `Strict-Transport-Security` sudah memakai `includeSubDomains`.
6. Sesi login (localStorage) terikat origin: pengguna masuk sendiri di setiap subdomain. Ini disengaja. Akun yang membuka subdomain perumahan lain (atau apex) melihat pemberitahuan dengan tombol ke alamatnya sendiri.
7. Variabel build frontend (Pages → Settings → Environment variables): `VITE_BASE_DOMAIN` hanya perlu diisi bila domain dasar bukan `satupagar.web.id` (staging); `VITE_DEFAULT_ESTATE_SLUG` jangan diisi di produksi (hanya untuk dev di `localhost`/IP).

### E.2 Supabase Auth dan secret 👤
1. Authentication → URL Configuration: **Site URL** = `https://satupagar.web.id`; **Redirect URLs** tambahkan `https://satupagar.web.id/**` dan `https://*.satupagar.web.id/**`. Tanpa baris wildcard ini tautan undangan/pemulihan sandi jatuh kembali ke Site URL dan pengguna mendarat di apex tanpa perumahan. Pada staging pakai domain staging yang setara.
2. Secret Edge Functions: `supabase secrets set PUBLIC_BASE_DOMAIN=satupagar.web.id` (tanpa `https://`, tanpa jalur; nilai tidak valid diabaikan). Fungsi `invite-staff` dan `platform-invite-admin` membuat tautan `https://<slug>.satupagar.web.id/atur-sandi`. Bila `PUBLIC_BASE_DOMAIN` kosong, tautan memakai `PUBLIC_SITE_URL` (lalu default lokal).
3. Deploy: `supabase functions deploy` (workflow deploy sudah menerapkan semua fungsi; `platform-invite-admin` memakai `verify_jwt = true`).
4. Pastikan Custom Access Token Hook tetap aktif (hook baru mengosongkan klaim perumahan untuk admin platform dan perumahan nonaktif).

### E.3 Membuat admin platform pertama 👤
Hanya pemilik platform yang melakukannya, bukan agen.
1. Siapkan kotak surat khusus (bukan akun pengurus perumahan). Supabase Dashboard → Authentication → Users → *Add user* (centang auto-confirm) atau undang lewat email, lalu atur kata sandi.
2. Dari mesin yang punya layanan `psql` ke database tujuan:
   ```sh
   PGSERVICE=satupagar-prod node scripts/bootstrap-platform-admin.ts <email-admin-platform>
   ```
   Skrip menolak akun yang belum terkonfirmasi, sudah terikat perumahan, atau sudah punya peran perumahan (admin platform harus tanpa perumahan).
3. Masuk di `https://satupagar.web.id/masuk`, daftarkan MFA TOTP, lalu buka `/platform`. Setiap tindakan platform memerlukan sesi `aal2`; sesi tanpa MFA ditolak (`auth.mfa_required`).
4. Lokal: `platform@satupagar.test` / `Password123!` dibuat oleh `supabase/seed.sql` (hanya dev). Perumahan dev: `kir2` (data lengkap) dan `demo` (kosong), dibuka di `http://kir2.localhost:5173` dan `http://demo.localhost:5173`; konsol di `http://localhost:5173/platform`. Untuk mencoba undangan lokal jalankan `supabase functions serve --env-file <berkas berisi PUBLIC_BASE_DOMAIN=localhost:5173>` (setelah mengubah `supabase/config.jsonc`, jalankan ulang `supabase stop && supabase start` agar Auth memuat daftar redirect `*.localhost`).

### E.4 Membuat perumahan baru dari awal sampai admin masuk 👤
1. Konsol platform (`/platform`, aal2) → *Buat perumahan*: slug (huruf kecil, angka, tanda hubung; 2-40 karakter; bukan `www app admin api platform mail static assets auth supabase`), nama, kota, zona waktu. Hasilnya langsung punya pengaturan, 18 kategori kas, 8 folder dokumen, Pos Utama, dan shift Pagi/Siang/Malam. (Setara: `scripts/seed-estate.sql` untuk jalur tanpa konsol.)
2. 👤 Cloudflare: daftarkan `<slug>.satupagar.web.id` di Pages bila tidak memakai wildcard (E.1 langkah 3). Cek `https://<slug>.satupagar.web.id` terbuka dan menampilkan nama perumahan.
3. Konsol → *Undang Admin Sistem pertama*: email + nama. Edge Function `platform-invite-admin` mengirim email berisi tautan ke `https://<slug>.satupagar.web.id/atur-sandi` dan mengangkat akun itu sebagai `super_admin`. Bila perumahan sudah punya Admin Sistem, ditolak (`platform.estate_has_admin`); admin berikutnya ditambah oleh Admin Sistem itu sendiri (Manajemen Peran).
4. Admin membuka tautan, mengatur kata sandi, mendaftarkan MFA, lalu mengisi struktur (impor CSV RT/blok/rumah), tarif IPL, rekening kas, dan kode undangan rumah (lihat bagian C.7-C.9).
5. Menonaktifkan: konsol → *Nonaktifkan*. Pengguna perumahan itu kehilangan akses paling lama dalam 1 jam (umur JWT) dan melihat "perumahan nonaktif"; data tetap utuh dan job retensi tetap berjalan; aktifkan kembali kapan saja.

### E.6 Perumahan demo di staging (`demo-kir2`) 👤
Alamat demo: `https://demo-kir2.satupagar.web.id`, dilayani proyek Pages staging dan database staging. Domain dasar staging sama dengan produksi (`satupagar.web.id`), jadi workflow staging tidak menyetel `VITE_BASE_DOMAIN`; slug perumahan = `demo-kir2`. Subdomain satu tingkat dicakup Universal SSL (E.1 langkah 4).
0. Frontend: proyek Cloudflare Pages tersambung ke repo GitHub (Connect to Git, production branch `main`, build `pnpm build`, output `dist`). Variabel build di Pages: `NODE_VERSION=24`, `PNPM_VERSION=11`, `VITE_APP_ENV=staging`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_FIREBASE_*`, `VITE_SENTRY_DSN` (opsional). Proyek Direct Upload tidak bisa dialihkan ke Git; buat ulang.
1. Cloudflare → Workers & Pages → proyek staging → Custom domains → *Set up a custom domain* → `demo-kir2.satupagar.web.id` (CNAME dibuat otomatis).
2. Supabase staging → Authentication → URL Configuration: Redirect URLs berisi `https://*.satupagar.web.id/**`. Secret Edge Function `PUBLIC_BASE_DOMAIN=satupagar.web.id`.
3. Supabase staging → SQL Editor: tempel seluruh `scripts/seed-demo-kir2.sql` dan jalankan. Tanpa mengubah apa pun, skrip membuat sandi acak dan menampilkannya di grid hasil (hanya sekali; salin saat itu). Atau ganti teks di baris `v_password` dengan sandi sendiri (12+ karakter, tidak diawali `GANTI`). Hanya untuk staging, bukan produksi. Boleh dijalankan ulang; ulangan mereset sandi semua akun demo ke sandi run itu. Data semuanya fiktif.
4. Akun demo `<nama>@demo-kir2.test` (admin, ketua.rw, ketua.rt1-3, bendahara, sekretaris, koordinator, security1-2, warga, calon.warga), semuanya memakai sandi dari langkah 3. Tidak ada kotak surat sungguhan; sandi diatur lewat SQL, bukan lewat email.
5. Mengulang: menjalankan `scripts/seed-demo-kir2.sql` lagi aman (idempoten): email yang sudah ada tidak menimbulkan galat, hanya data yang kurang dilengkapi dan sandi semua akun demo diganti dengan sandi putaran itu. Untuk mengosongkan perumahan sepenuhnya (tagihan, pinjaman, iuran, persetujuan hasil uji ikut hilang) jalankan `scripts/reset-demo-kir2.sql` di SQL Editor staging: bawaannya hanya melaporkan isi yang akan dihapus; ubah `v_execute` menjadi `true` untuk menghapus, lalu jalankan seed lagi. Skrip menolak bila ada akun non-demo di perumahan itu, kecuali `v_delete_real_accounts` diubah menjadi `true`. Hanya untuk staging.

Templat email Auth (`supabase/templates/*.html`, berbahasa Indonesia) hanya terpasang di proyek hosted setelah didorong: `scripts/push-email-templates.sh <project-ref>`. Skrip itu hanya mengirim keempat templat, tidak pengaturan Auth lain. Di paket gratis Supabase menolaknya kecuali SMTP kustom sudah dipasang (Authentication > SMTP Settings); SMTP kustom juga yang membuat email konfirmasi sampai ke warga.

### E.7 Cloudflare Turnstile pada masuk, daftar, dan lupa sandi 👤
Pemeriksaan bot untuk tiga formulir publik. Supabase yang memverifikasi token; frontend hanya menampilkan widget dan mengirim token.
1. Cloudflare → Turnstile → Add widget. Hostname: `satupagar.web.id` (mencakup semua subdomain perumahan) dan `localhost` bila perlu uji lokal. Mode Managed. Salin **Site key** dan **Secret key**.
2. **Urutan penting.** Pertama, isi `VITE_TURNSTILE_SITE_KEY` (site key, publik) di lingkungan build frontend dan deploy. Baru setelah situs menampilkan widget, aktifkan di Supabase: Authentication → Attack Protection → *Enable CAPTCHA protection* → Provider Turnstile → tempel **Secret key**. Bila diaktifkan lebih dulu, masuk, daftar, dan lupa sandi gagal untuk semua pengguna karena frontend belum mengirim token.
3. Secret key hanya ada di Supabase. Jangan menaruhnya di `.env`, repo, atau Pages.
4. Tanpa `VITE_TURNSTILE_SITE_KEY` widget tidak dirender dan tidak ada token yang dikirim (lokal dan lingkungan tanpa CAPTCHA tetap normal).
5. `public/_headers` mengizinkan `https://challenges.cloudflare.com` di `script-src`, `frame-src`, dan `connect-src`.
6. Uji: buka `/masuk`, widget muncul, masuk berhasil. Kunci uji Cloudflare (`1x00000000000000000000AA` selalu lolos) bisa dipakai di staging sebelum kunci asli.

### E.5 Pemantauan job per perumahan
Kegagalan satu perumahan di cron tidak menghentikan perumahan lain; hasilnya ada di `job_runs`:
```sql
select started_at, job_name, estate_id, error from public.job_runs
where status = 'failed' and estate_id is not null order by started_at desc limit 50;
```
Jalankan sebagai pemilik database (SQL editor). Baris ber-`estate_id` hanya terlihat oleh Admin Sistem perumahan itu sendiri lewat API. Tagihan bulanan yang gagal untuk satu perumahan tidak dicoba ulang otomatis: setelah penyebabnya diperbaiki, panggil `generate_monthly_bills(estate_id, 'YYYY-MM-01')` (idempoten).

## Pengecekan bukti transfer oleh AI (D46)

Tidak ada rahasia global baru: fungsi `verify-payment-proofs` memakai `INTERNAL_FUNCTION_SECRET` dan rahasia Vault
`supabase_project_url` / `internal_function_secret` yang sama dengan pengiriman push. Setelah `supabase functions deploy
verify-payment-proofs`, Super Admin tiap perumahan mengisi kunci `ai.sumopod.com` dan menyalakan fitur dari
**Pengaturan → Pengecekan AI** (kunci disimpan di Vault per perumahan, tidak pernah di repo).

- Fitur mati bawaan; tanpa kunci atau dengan fitur mati, pembayaran tidak masuk antrean AI dan dicek manual seperti biasa.
- Masalah konfigurasi tampil di tabel `job_runs`: `proof_check_dispatch` (Vault kosong), `proof_check_ai_key` (kunci ditolak),
  `proof_check_worker` (klaim atau simpan hasil gagal), `proof_check_enqueue` (trigger antrean).
- Uji lokal ujung ke ujung tidak mungkin dengan Supabase lokal: tautan bukti bertanda tangan memakai alamat internal
  (`SUPABASE_URL` lokal) yang tidak dapat dijangkau `ai.sumopod.com`. Cukup uji di proyek yang dapat diakses publik.

