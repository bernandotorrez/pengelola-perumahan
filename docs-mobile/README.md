# SatuPagar Mobile — Dokumen Perencanaan (Flutter, Android dulu)

> **Status:** Draft v1 · 2026-12-19 · menunggu persetujuan pengurus.
> **Induk:** set dokumen ini *melengkapi* [`docs/`](../docs/README.md), bukan menggantikannya. Semua aturan data, keamanan, peran, dan alur bisnis tetap mengikuti `docs/`. Dokumen di sini hanya mengatur **aplikasi mobile Flutter** dan **lapisan edge Cloudflare**.

## 1. Jawaban singkat untuk tiga pertanyaan awal

**1) "Saya tidak punya VPS, backend-nya di mana?"**
Tidak perlu VPS. Backend SatuPagar **sudah ada di Supabase**: Postgres + RLS (penjaga keamanan), RPC, Auth, Storage, Realtime, Edge Functions, dan pg_cron. Aplikasi Flutter memanggil Supabase langsung lewat `supabase_flutter`, persis seperti versi web memakai `supabase-js`. Semua aturan akses tetap ditegakkan database, jadi tidak ada logika bisnis yang perlu ditulis ulang.

**2) "Bisa di Cloudflare Workers & Pages?"**
Bisa, untuk bagian yang memang butuh server di luar database:
- **Cloudflare Workers** menjalankan `satupagar-edge` ([`workers/edge`](../workers/edge/README.md)): konfigurasi aplikasi (versi minimum APK, mode pemeliharaan) dan **push uji** untuk mengecek bunyi + getar. Paket gratis cukup untuk awal.
- **Cloudflare Pages** tetap menjadi rumah web React, ditambah file `/.well-known/assetlinks.json` (agar tautan `https://<slug>.satupagar.web.id/...` membuka aplikasi) dan halaman unduh.
- **Bahasa: TypeScript, bukan Go (M03).** Go hanya bisa berjalan di Workers lewat WebAssembly dengan library komunitas (`syumai/workers-go`), bundel besar, dan rawan melewati batas CPU 10 ms paket gratis. TypeScript adalah bahasa asli Workers, dokumentasinya lengkap, dan kode FCM yang sudah teruji di `supabase/functions/_shared/fcm.ts` bisa dipakai ulang.

**3) "Saat ada push notif, HP sekalian getar, bisa?"**
Bisa. Di Android, getar diatur per **kanal notifikasi**. Aplikasi membuat 4 kanal saat pertama dibuka, masing-masing dengan pola getar sendiri (Darurat paling panjang dan berulang). Server mengirim `channel_id` di setiap push, sehingga HP bergetar walau aplikasi tertutup. Batasan dan cara uji ada di [`09-push-notifikasi-dan-getar.md`](09-push-notifikasi-dan-getar.md).

## 2. Daftar dokumen

| # | File | Isi |
|---|---|---|
| 0 | `README.md` (ini) | Ringkasan, aturan, log keputusan mobile |
| 1 | [`01-prd-mobile.md`](01-prd-mobile.md) | Tujuan, peran, cakupan per fase, user story & AC khusus mobile, NFR |
| 2 | [`02-arsitektur-mobile.md`](02-arsitektur-mobile.md) | Pilihan backend (VPS vs Supabase vs Cloudflare), stack Flutter, struktur folder, konvensi, flavor |
| 3 | [`03-design-system-mobile.md`](03-design-system-mobile.md) | Token warna/tipografi ke `ThemeData`, komponen, haptic, aksesibilitas TalkBack |
| 4 | [`04-data-dan-kontrak.md`](04-data-dan-kontrak.md) | Tabel/RPC yang dipakai mobile, perubahan skema minimal, kontrak payload push |
| 5 | [`05-security-mobile.md`](05-security-mobile.md) | Model ancaman mobile, penyimpanan sesi, rahasia, layar sensitif, rilis |
| 6 | [`06-alur-mobile.md`](06-alur-mobile.md) | Diagram alur: start & force update, login, push, panic, tamu, bayar |
| 7 | [`07-api-backend-mobile.md`](07-api-backend-mobile.md) | Pemakaian Supabase per layar, API `satupagar-edge`, kontrak FCM |
| 8 | [`08-roadmap-mobile.md`](08-roadmap-mobile.md) | Fase M0–M5, daftar tugas `TMx.yy`, Definition of Done mobile |
| 9 | [`09-push-notifikasi-dan-getar.md`](09-push-notifikasi-dan-getar.md) | Kanal, pola getar, kode Dart, alarm panic, matriks uji perangkat |
| 10 | [`10-deploy-cloudflare.md`](10-deploy-cloudflare.md) | Runbook Workers + KV + secret + Pages + biaya |
| — | [`CHANGELOG-DOCS.md`](CHANGELOG-DOCS.md) | Riwayat perubahan dokumen mobile |

**Urutan membaca untuk AI Agent:** `docs/README.md` → README ini → dokumen sesuai tugas → `docs/` yang dirujuk.

**Prioritas saat bertentangan:** `docs/05-security` > `docs/04-database-schema` > `docs/01-prd` > `docs-mobile/05` > `docs-mobile/04` > `docs-mobile/01` > `docs/07` > `docs-mobile/07` > `docs-mobile/09` > sisanya. Catat konflik di `docs-mobile/CHANGELOG-DOCS.md`; bila menyangkut aturan bersama, catat juga di `docs/CHANGELOG-DOCS.md`.

## 3. Aturan wajib (tambahan untuk mobile)

Semua aturan `docs/README.md` §3 tetap berlaku (RLS, `estate_id`, NIK lewat RPC, uang `bigint`, waktu UTC → `Asia/Jakarta`, data keuangan tidak di-DELETE, i18n, WCAG 2.2 AA). Tambahan:

1. 🔒 **Tidak ada kunci `service_role` di APK maupun di Worker Cloudflare.** APK dan Worker hanya memegang anon key (publik) + JWT pengguna. Kunci `service_role` tetap hanya di secret Supabase Edge Functions.
2. 🔒 **APK tidak pernah menjadi satu-satunya penjaga.** Menyembunyikan tombol di Flutter hanya kenyamanan; otorisasi tetap di RLS/RPC.
3. 🔒 **NIK/No. KK tidak pernah disimpan di perangkat** (tidak di cache, `shared_preferences`, log, Sentry, atau screenshot: layar pembuka identitas memakai `FLAG_SECURE`).
4. **Logika bisnis tidak diduplikasi di Dart.** Perhitungan tagihan, alokasi pembayaran, status kepatuhan, penerima panic: panggil RPC. Dart hanya validasi bentuk input (cermin skema zod web).
5. **Teks UI lewat l10n (`lib/l10n/app_id.arb`)**, pesan yang sama dengan web memakai teks yang sama dengan `src/locales/id.json` (kunci ARB berbentuk camelCase: `auth.sign_in` → `authSignIn`). Tanpa emoji di UI; ikon dari set Lucide (sama dengan web, D37).
6. **Kanal notifikasi berversi** (`panic_v1`, …). Pola getar/suara tidak boleh diubah di tempat; buat ID baru (lihat dok 09).
7. **Dependensi Flutter hanya dari daftar `02-arsitektur-mobile.md` §4**; tambahan dicatat alasannya di PR.
8. **Satu tugas = satu PR kecil**, judul diawali ID tugas mobile, mis. `[TM1.03] Create Android notification channels`.

## 4. Glosarium tambahan

| Istilah | Arti |
|---|---|
| Kanal notifikasi | *Notification channel* Android 8+: menentukan suara, getar, tingkat kepentingan; dapat diatur pengguna di Setelan |
| Data message | Push FCM tanpa blok `notification`; aplikasi sendiri yang menampilkan notifikasi (dipakai untuk alarm panic) |
| Full-screen intent | Notifikasi yang membuka layar penuh di atas layar kunci (alarm security) |
| Edge / `satupagar-edge` | Cloudflare Worker TypeScript di `workers/edge` |
| Flavor | Varian build: `staging` (`id.satupagar.app.staging`) dan `prod` (`id.satupagar.app`) |
| Force update | APK lebih lama dari `min_android_version_code` diminta memperbarui sebelum dipakai |

## 5. Log keputusan mobile

Kolom **Oleh**: *Pengguna* = diminta pemilik proyek dalam percakapan · *Claude* = usulan desain yang perlu dicek pengurus.

| # | Keputusan | Oleh | Alasan |
|---|---|---|---|
| M01 | Aplikasi mobile ditulis ulang dengan **Flutter (Dart)**, **Android dulu**. Menggantikan rencana APK Capacitor (bagian APK dari D11, tugas T2.02 dan bagian native T2.09/T2.12). Web tetap React | Pengguna | Rasa native, kontrol penuh atas notifikasi, getar, dan alarm |
| M02 | **Tanpa VPS.** Flutter langsung ke Supabase (`supabase_flutter`); RLS/RPC/Edge Functions yang sama dengan web | Claude | Keamanan sudah di database; satu sumber logika; biaya nol tambahan |
| M03 | Lapisan edge di **Cloudflare Workers memakai TypeScript**, bukan Go. Prototipe Go (WebAssembly) dibatalkan | Pengguna | Go di Workers hanya lewat WASM + library komunitas, referensi sedikit, rawan batas CPU; TS bahasa asli Workers dan bisa memakai ulang kode FCM |
| M04 | Worker **tidak** memegang `service_role`; memanggil Supabase dengan JWT pengguna + anon key | Claude | Aturan 🔒 3 `docs/README.md`; kebocoran Worker tidak membuka seluruh database |
| M05 | Cakupan Worker v1: `GET /v1/app/config` dan `POST /v1/push/test`. Pengiriman push sungguhan **tetap** dari Supabase (`send-push`, `panic-dispatch`) | Claude | Satu pengirim push; Worker tidak perlu membaca token pengguna lain |
| M06 | **Semua kanal notifikasi bergetar**, dengan pola berbeda per kanal (mengubah `docs/02` §8 yang sebelumnya: tagihan & info tanpa getar) | Pengguna | Permintaan: "saat ada push notif HP sekalian getar" |
| M07 | Alarm panic = **data message prioritas tinggi**; aplikasi menampilkan notifikasi kanal `panic_v1` (full-screen untuk security, suara alarm `USAGE_ALARM`, berulang sampai disentuh) | Claude | Satu-satunya cara agar alarm tetap tampil dan berbunyi saat aplikasi tertutup |
| M08 | Payload FCM dari Supabase ditambah `android.notification.channel_id` per kategori (perubahan kecil `supabase/functions/_shared/fcm.ts`) | Claude | Tanpa ini Android memakai kanal bawaan dan pola getar per kategori hilang |
| M09 | State **Riverpod**, routing **go_router**, sesi di **flutter_secure_storage** | Claude | Populer, teruji, cocok untuk AI Agent; sesi terenkripsi Keystore |
| M10 | `applicationId` `id.satupagar.app` (+ `.staging`), `minSdk 26` (Android 8), `targetSdk` mengikuti syarat Google Play saat rilis | Claude | Sama dengan BR11.1 |
| M11 | Mobile **tidak memakai subdomain**. Perumahan diketahui dari klaim JWT `estate_id` setelah login; nama perumahan dari `get_my_estate_slug()` + `get_estate_public(slug)` | Claude | Satu proyek Supabase (D41); pengguna tidak perlu memilih perumahan |
| M12 | Fitur administrasi berat (laporan kas, struktur, RBAC, matriks persetujuan, audit) **tetap di web**. Mobile untuk warga, security, dan aksi cepat pengurus (verifikasi bayar, persetujuan, notifikasi) | Claude | Pola kerja pengurus di laptop (persona Pak Hendra, Bu Ani) |
| M13 | iOS belum dibangun; iPhone tetap memakai PWA (BR11.2). Kode Flutter tetap ditulis lintas-platform agar iOS bisa menyusul | Pengguna | Fokus Android dulu |
| M14 | Distribusi: Google Play (internal testing → closed → production). APK langsung hanya untuk perangkat security yang dikelola pengurus | Claude | Sesuai spike T2.01 |
