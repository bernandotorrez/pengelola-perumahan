# Pengurus Mendaftarkan Akun Warga — Rencana Implementasi (T1.33, D63)

> Status: **menunggu persetujuan asumsi A1–A9** sebelum implementasi. Cabang `codex/admin-register-resident` (dari `origin/main`, worktree `aplikasi_kelola_perumahan-daftar-warga`). Migration memakai timestamp `20270113…` (setelah iklan UMKM `20270112…`).

**Tujuan.** Dua jalur punya akun warga: (1) warga mendaftar sendiri (alur D18 yang ada, **tidak diubah**); (2) pengurus mendaftarkan warga dari halaman admin. Pada jalur 2 pengurus **tidak pernah mengetahui atau menetapkan password**: pengurus menerima tautan khusus sekali pakai dan mengirimkannya lewat tombol WhatsApp (`wa.me`); warga membuka tautan, mengatur password sendiri, lalu masuk.

## Temuan dari kode yang ada

- Warga mendaftar sendiri: `signUp` → trigger `handle_new_user` (profil tanpa `estate_id`) → kode rumah (`invite-redeem` mengisi `profiles.estate_id`) → `submit_household` (`pending_verification`) → Ketua RT/Admin Sistem `verify_household` (aal2, `has_role_fresh`/`is_rt_head_of_fresh`).
- Undangan staf (`invite-staff` + `prepare_staff_invite` + trigger `attach_staff_invite`) sudah memakai pola "RPC pemanggil memvalidasi dulu → Edge Function (service role) membuat akun". Pola yang sama dipakai di sini.
- Halaman `/atur-sandi` memakai sesi recovery/invite Supabase; **tidak cocok** untuk WhatsApp (lihat A4).
- Sentry sudah menyaring PII (`src/app/sentry.ts`); `_headers` sudah punya pola `no-store` + `no-referrer` untuk `/g/*`.

## Asumsi yang perlu disetujui (belum diputuskan dokumen)

| # | Asumsi | Alasan / alternatif |
|---|---|---|
| A1 | **Siapa boleh mendaftarkan:** `super_admin` (semua RT) dan `ketua_rt` (hanya rumah di RT-nya). Wajib `aal2` dan pemeriksaan peran *fresh* (bukan klaim JWT). Sama persis dengan hak `verify_household`. `ketua_rw`/`sekretaris` tidak termasuk (mereka juga tidak bisa memverifikasi KK). | Mendaftarkan akun yang langsung terverifikasi = hak verifikator. Mudah dilebarkan nanti. |
| A2 | **Akun hasil daftar pengurus langsung terverifikasi** (KK `verified`, penghuni terhubung, klaim `warga` aktif begitu warga masuk). Pengurus yang mendaftarkan sudah berstatus verifikator, jadi tidak ada verifikasi kedua. Diaudit `rpc:register_resident`. Implementasi memanggil `verify_household(approve)` di dalam RPC agar logika (hunian rumah, notifikasi, audit) tidak digandakan. | Alternatif: tetap `pending_verification` lalu Ketua RT menyetujui (lebih lambat; pengurus yang sama harus menekan dua kali). |
| A3 | **Data yang diisi pengurus:** rumah, nama, **email** (login, D21; wajib), **nomor HP** (wajib; dipakai tombol WhatsApp; dinormalisasi ke `62…`), status hunian. Warga terdaftar sebagai **kepala KK saja**; anggota keluarga, NIK, dan No. KK dilengkapi warga sendiri (NIK/KK tidak pernah lewat form pengurus ini, aturan 5). | Menjaga NIK/KK hanya di RPC identitas. |
| A4 | **Tautan = token buatan sendiri, bukan tautan undangan/recovery Supabase.** Alasan: (a) tautan Supabase sekali pakai dikonsumsi oleh *GET*; WhatsApp membuat pratinjau tautan di perangkat pengirim sehingga token habis sebelum warga membukanya; (b) masa berlaku OTP Supabase bawaan 1 jam, terlalu pendek untuk WhatsApp. Token: 32 byte acak (base64url), **hanya hash SHA-256 yang disimpan**, kedaluwarsa **72 jam**, sekali pakai, membuat ulang tautan mencabut yang lama. Bentuk tautan `https://<slug>.<domain>/aktivasi#t=<token>`: token ada di *fragment* sehingga tidak pernah dikirim ke server, tidak masuk log akses/CDN, tidak ikut `Referer`, dan pemindai pratinjau yang hanya GET tidak mengonsumsinya. | Alternatif `auth.admin.generateLink` ditolak karena (a)/(b). |
| A5 | Halaman `/aktivasi` menghapus fragment dari URL segera (`history.replaceState`), `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `noindex`; Sentry diberi pola penyaring token; tautan hanya hidup di state komponen (tidak di cache TanStack Query/localStorage), hilang saat dialog ditutup. | Aturan "tautan tidak masuk log/Sentry/cache". |
| A6 | Pada halaman aktivasi warga **mencentang persetujuan Kebijakan Privasi** (sama dengan daftar sendiri) → `profiles.privacy_consent_*`. Setelah password diatur, halaman langsung masuk otomatis. Email dianggap terkonfirmasi (`email_confirm: true`): bukti kepemilikan adalah penguasaan tautan WhatsApp. | UU PDP: persetujuan warga sendiri, bukan pengurus. |
| A7 | Email yang sudah punya akun ditolak (`resident.email_exists`); pengurus diminta memakai alur lama. Tidak ada impor massal, tidak ada pengiriman email otomatis. | Cakupan kecil dulu. |
| A8 | Pengurus melihat daftar **"Menunggu aktivasi"** (nama, rumah, HP, sisa waktu; tanpa token) dengan tombol **Buat ulang tautan** dan **Kirim lewat WhatsApp**. Membatalkan pendaftaran yang salah **tidak termasuk** (tindak lanjut). | Token tidak dapat dipulihkan (hanya hash), jadi "buat ulang" satu-satunya cara. |
| A9 | Pesan WhatsApp (i18n): sapaan, nama perumahan (`estates.name`), tautan, masa berlaku. Dibuka lewat `https://wa.me/<62…>?text=<pesan ter-encode>` dengan `noopener,noreferrer`. Pesan memuat tautan itu sendiri, jadi keamanannya bertumpu pada kedaluwarsa 72 jam + sekali pakai. | Tidak dapat dihindari bila dikirim lewat WhatsApp. |

## Arsitektur

**Database (migration `20270113010100_admin_register_resident.sql`):**
- `private.resident_registrations_pending` (nonce, email, estate, unit, inviter, data, `expires_at` 10 menit) dan `private.resident_activations` (`id, estate_id, user_id, token_hash unique, created_by, expires_at, used_at, revoked_at`). Skema `private`: tidak terbuka ke API; RLS diaktifkan tanpa policy (sesuai pola tabel `private` lain), akses hanya lewat fungsi `security definer`.
- `public.prepare_resident_registration(p_unit_id, p_email, p_full_name, p_phone, p_occupancy)` → nonce. Memeriksa A1 (fresh + aal2 + RT scope), rumah milik perumahan pemanggil, email belum terpakai, bentuk data.
- `public.finish_resident_registration(p_nonce, p_user_id)` → token plaintext (sekali). Memeriksa nonce milik pemanggil dan metadata akun auth; mengisi `profiles` (estate, nama, HP), membuat KK + penghuni kepala, memanggil `verify_household`, menerbitkan token, audit.
- `public.reissue_resident_activation(p_user_id)` → token baru (mencabut yang lama; hanya untuk akun yang belum aktif); `public.list_pending_resident_activations()`.
- `private.consume_resident_activation(p_token_hash, p_ip, p_consent_version)` dan `private.release_resident_activation(p_token_hash)`: hanya `service_role`; rate limit per IP (`private.rate_limits`), tanggal kedaluwarsa dan sekali pakai dicek di baris yang sama (`update … where used_at is null … returning`).
- Notifikasi ke Ketua RT tidak dikirim (pengurus sendiri yang mendaftarkan); audit log mencatat siapa mendaftarkan siapa (tanpa token/HP).

**Edge Functions:**
- `register-resident` (JWT, klaim `aal2` diperiksa dua kali seperti `platform-invite-admin`): RPC prepare → `auth.admin.createUser({email, email_confirm: true, user_metadata:{full_name, resident_registration_nonce}})` dengan password acak yang dibuang → RPC finish sebagai pemanggil. Gagal setelah akun dibuat → `deleteUser` (kompensasi). Tidak ada `console.log` isi permintaan/respons. Mengembalikan `{ user_id, token, expires_at }`.
- `resident-activate` (publik, `verify_jwt = false`, POST): `{action:'check'|'activate', token, password, consent}`; token di *body*, bukan URL. `activate`: consume → `auth.admin.updateUserById(password)`; bila gagal → release agar bisa dicoba lagi. Service role hanya di fungsi ini.

**Frontend (`src/features/residents/registration/`):**
- Halaman admin `/admin/warga/daftarkan` (menu Master Data › Data Warga; `ADMIN_ACCESS`: `super_admin`, `ketua_rt`): formulir (HeroUI + i18n, tanpa emoji) → dialog hasil dengan tombol WhatsApp, **Salin tautan**, peringatan sekali pakai; tabel "Menunggu aktivasi".
- Rute publik `/aktivasi` (`AuthLayout`): cek token → formulir password + persetujuan privasi → masuk otomatis.
- `toWhatsAppNumber()` (normalisasi `08…`/`+62…`/`62…` → `62…`) dan `buildActivationWhatsAppUrl()` murni, diuji.

## Tugas

- [ ] **1. Migration + pgTAP** `supabase/tests/131_admin_register_resident.test.sql`: peran (warga, sekretaris, ketua_rw, ketua_rt RT lain ditolak; ketua_rt RT sendiri dan super_admin diterima), aal1 ditolak, peran dicabut ditolak, isolasi perumahan, email sudah ada, KK `verified` + klaim `warga`, hanya hash tersimpan, kedaluwarsa, sekali pakai, buat ulang mencabut lama, rate limit, `consume` hanya `service_role`, tabel baru tertutup untuk `anon`/`authenticated`.
- [ ] **2. Edge Functions** + tes Vitest untuk helper bersama (`_shared/residentRegistration.ts`: parse body, pemetaan galat).
- [ ] **3. Frontend + tes komponen** (form, dialog WhatsApp, halaman aktivasi, normalisasi nomor), rute `/admin/warga/daftarkan` dan `/aktivasi`, `_headers`, penyaring Sentry, i18n `id.json`.
- [ ] **4. Dokumen:** `README` D63, `CHANGELOG-DOCS`, `01-prd` (F00), `04` (tabel/RPC), `05` (§ pendaftaran + T4), `06` (diagram alur 2), `07` (RPC + Edge Function), `08` (T1.33).
- [ ] **5. Verifikasi:** `pnpm gen:types`, `supabase db reset && supabase test db`, `pnpm lint && pnpm typecheck && pnpm test`.

## Batasan

Jangan ubah migration lama; jangan menjalankan migration ke staging/produksi; `service_role` hanya di Edge Function; jangan commit sebelum diminta; hentikan hanya layanan lokal yang saya mulai.
