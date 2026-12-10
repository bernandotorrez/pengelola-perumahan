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
| Domain | mis. `wargakir.id` | tahunan |

## B. Staging
1. 👤 Supabase: buat project `warga-kir-staging`, region **Southeast Asia (Singapore)**; simpan *project ref* & *database password* di pengelola rahasia.
2. 👤 Supabase → Authentication → Hooks: aktifkan **Custom Access Token** → `private.custom_access_token_hook` (setelah migration pertama di-push).
3. 👤 Supabase → Authentication → Providers: Email aktif, konfirmasi email aktif, *leaked password protection* aktif; MFA TOTP aktif; SMTP kustom diisi.
4. 👤 Cloudflare Pages: buat project `warga-kir-staging` (direct upload); buat API token dengan izin Pages:Edit.
5. 👤 Sentry: project `warga-kir-web` (React); salin DSN.
6. 👤 GitHub → Settings → Secrets: `SUPABASE_ACCESS_TOKEN`, `STAGING_REF`, `STAGING_DB_PASSWORD`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL_STAGING`, `VITE_SUPABASE_ANON_KEY_STAGING`, `VITE_SENTRY_DSN`.
7. Agent/developer: workflow `deploy-staging` berjalan pada push ke `main` (migration → functions → build → Pages).
8. 👤 Buat akun uji staging (email pribadi pengurus atau alias) — **bukan** data warga asli.

## C. Produksi (T1.31)
1. 👤 Project `warga-kir-prod` (Pro, Singapore), PITR aktif, *Network restrictions* untuk akses database langsung (hanya IP tepercaya), MFA wajib untuk semua anggota organisasi Supabase, maksimal 2 anggota.
2. 👤 Vault: buat `identity_encryption_key` & `identity_hmac_key` (lihat `rotasi-kunci.md` langkah 2, tanpa sufiks versi), simpan salinan di pengelola rahasia.
3. 👤 Secret Edge Functions: `FCM_SERVICE_ACCOUNT_JSON`, `INTERNAL_FUNCTION_SECRET` (acak 32 byte; juga disimpan di Vault untuk pg_net), `PUBLIC_SITE_URL`.
4. 👤 Domain → Cloudflare Pages produksi; `_headers` aktif; HTTPS otomatis.
5. Agent/developer: `supabase db push` ke produksi via workflow rilis (tag `vX.Y.Z`, persetujuan manual).
6. 👤 Isi data awal sesuai `04-database-schema.md` §21: impor CSV rumah, tarif IPL dari bendahara, rekening tujuan; jalankan `scripts/bootstrap-admin.ts` untuk super_admin pertama (email pengurus TI).
7. 👤 Cetak lembar kode undangan per rumah (fitur T1.02) dan bagikan lewat Ketua RT.
8. Uji restore (lihat `restore-backup.md`) sebelum go-live.
