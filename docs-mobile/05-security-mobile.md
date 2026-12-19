# 05 — Keamanan Mobile & Edge

Dokumen induk: [`docs/05-security.md`](../docs/05-security.md) — **prioritas tertinggi**. RBAC, RLS, enkripsi NIK, storage policy, UU PDP, dan audit tidak berubah. Dokumen ini menambah ancaman dan kontrol untuk APK Flutter dan Worker Cloudflare.

## 1. Model ancaman tambahan

| # | Ancaman | Kontrol |
|---|---|---|
| TM1 | APK dibongkar, penyerang mencari kunci | APK hanya memuat anon key + URL (memang publik). Tidak ada `service_role`, kunci FCM server, atau kunci signing. Semua otorisasi di RLS/RPC |
| TM2 | HP hilang / dipinjam | Sesi di `flutter_secure_storage` (Android Keystore); kunci aplikasi opsional biometrik/PIN; area pengurus kunci otomatis 30 menit; "Keluar dari semua perangkat" di web/aplikasi (Edge Function `admin-signout-user` untuk pengurus) |
| TM3 | Screenshot/rekaman layar data sensitif | `FLAG_SECURE` pada layar buka NIK/No. KK, kuitansi detail, dan layar kode MFA; layar lain bebas agar warga bisa berbagi tagihan |
| TM4 | Notifikasi membocorkan isi di layar kunci | Kanal `billing_v1`/`general_v1`: `visibility = private` (isi tersembunyi di layar kunci yang aman). `panic_v1`: `public` (sengaja, keselamatan). `security_v1`: `private` kecuali pengguna mengubah di Setelan |
| TM5 | Notifikasi palsu/tautan berbahaya | `data.link` hanya path relatif yang cocok dengan rute go_router; URL absolut ditolak |
| TM6 | Spam push uji / penyalahgunaan Worker | Rute push uji wajib JWT valid (diperiksa ke Supabase Auth), hanya mengirim ke token **milik pemanggil** (RLS), batas 3 per 10 menit per pengguna (KV, lunak) |
| TM7 | Worker dibobol / secret Cloudflare bocor | Worker hanya memegang anon key + service account FCM (peran pengirim pesan saja). Penyerang paling jauh bisa mengirim push ke token yang ia ketahui; rotasi kunci FCM di runbook `docs/runbooks/rotasi-kunci.md` (tambahkan bagian Cloudflare) |
| TM8 | Token FCM bocor dari log | Tidak pernah me-log token FCM, JWT, atau isi permintaan di aplikasi maupun Worker |
| TM9 | MITM di Wi-Fi publik | TLS bawaan Android; `android:usesCleartextTraffic="false"` di prod; Network Security Config hanya mengizinkan cleartext ke `10.0.2.2`/`127.0.0.1` pada flavor debug. Certificate pinning **tidak** dipakai (rotasi sertifikat Supabase/Cloudflare bisa mengunci pengguna) |
| TM10 | APK palsu di luar Play | Distribusi lewat Play (M14); halaman unduh resmi menautkan Play. APK langsung security ditandatangani kunci yang sama dan dipasang pengurus |
| TM11 | Intent/deep link dibajak | App Links terverifikasi (`assetlinks.json` dengan sidik SHA-256 kunci Play App Signing) untuk host `*.satupagar.web.id`; skema kustom `satupagar://` hanya untuk navigasi internal tanpa token |

## 2. Autentikasi di aplikasi

- Supabase Auth email + kata sandi, PKCE untuk alur tautan email (`/atur-sandi`, reset). Token pemulihan tidak pernah ditaruh di query string yang tercatat; ikuti alur web (fragment URL, D63).
- `aal2` wajib untuk peran pengurus sebelum layar/aksi pengurus (`docs/05` §2); RPC tetap memeriksa ulang.
- Perubahan peran (`role.changed`) → panggil `refreshSession()` saat notifikasi diterima atau aplikasi kembali ke depan.
- Logout: `unregister_device_token` → `signOut()` → hapus cache drift & secure storage → hapus notifikasi yang tampil.
- Hapus akun: lewat Edge Function `delete-my-account` (sama dengan web), lalu bersihkan perangkat.

## 3. Data di perangkat

| Data | Boleh disimpan? | Di mana |
|---|---|---|
| Sesi Supabase (access + refresh token) | ya | `flutter_secure_storage` dengan opsi Android bawaan (AES-GCM, kunci dibungkus Android Keystore); implementasi `SecureLocalStorage` |
| Tagihan, kuitansi ringkas, pengumuman, kartu tamu QR milik sendiri | ya (cache baca) | drift/SQLite di storage aplikasi; dihapus saat logout |
| NIK / No. KK | **tidak pernah** | ditampilkan sekali setelah `reveal_resident_identity`, tidak di-cache |
| Bukti transfer | tidak (kecuali file sementara saat unggah, dihapus setelah selesai) | cache sementara |
| Foto selfie absen / foto tamu | tidak setelah unggah | |
| Preferensi UI (tema, ukuran) | ya | `shared_preferences` |

Backup Android: `android:allowBackup="false"` dan `dataExtractionRules` mengecualikan semua (sesi tidak boleh ikut pindah ke HP lain lewat backup).

## 4. Izin Android

| Izin | Kapan diminta | Alasan ditampilkan |
|---|---|---|
| `POST_NOTIFICATIONS` (13+) | setelah layar penjelasan saat onboarding | "Agar tagihan, tamu, dan alarm darurat sampai ke HP Anda" |
| `VIBRATE` | otomatis (izin normal) | — |
| `USE_FULL_SCREEN_INTENT` | dideklarasikan; pada 14+ dicek `canUseFullScreenIntent()` dan petugas diarahkan ke Setelan | hanya akun security/koordinator |
| `CAMERA` | saat pertama memindai QR / foto bukti / selfie | |
| `ACCESS_FINE_LOCATION` | saat mengirim panic (opsional) & absen | "Lokasi dikirim hanya bersama sinyal darurat" |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | onboarding security saja, dengan alasan | Kebijakan Play membatasi izin ini; gunakan intent ke Setelan bila tidak memenuhi syarat |
| `ACCESS_NOTIFICATION_POLICY` (akses Jangan Ganggu) | opsional, security | agar alarm menembus mode Jangan Ganggu |

Tidak meminta izin kontak, SMS, telepon (memakai `ACTION_DIAL`, bukan panggilan langsung), atau penyimpanan luas.

## 5. Worker Cloudflare

- Secret hanya lewat `wrangler secret put`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FCM_SERVICE_ACCOUNT_JSON`. **Dilarang** menambah `SUPABASE_SERVICE_ROLE_KEY` ke Worker (aturan 🔒 README mobile no. 1).
- Service account FCM khusus Worker, peran minimum "Firebase Cloud Messaging API Admin" saja, terpisah dari yang dipakai Supabase Edge Functions agar bisa dicabut sendiri.
- Tanpa CORS: Worker hanya untuk aplikasi native; browser tidak diberi header izin lintas asal.
- Header respons: `Cache-Control: no-store` (kecuali config), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
- Log JSON tanpa PII/token (`{fn, route, event}`); Workers Observability aktif.
- Akses dasbor Cloudflare: akun organisasi dengan 2FA; token API CI dibatasi ke "Workers Scripts: Edit" untuk akun itu.

## 6. Rilis & rantai pasok

- R8/ProGuard aktif di rilis; simbol obfuscation diunggah ke Sentry (bukan ke repo).
- Play App Signing; kunci unggah disimpan di pengelola rahasia pengurus, tidak di laptop developer tanpa enkripsi.
- `flutter pub outdated` + Dependabot untuk `pubspec.lock` dan `workers/edge/package.json`.
- Sebelum rilis: checklist `docs/05` §11 + butir mobile: tidak ada log debug, `usesCleartextTraffic=false`, `FLAG_SECURE` di layar sensitif, `allowBackup=false`, versi minimum di Worker diperbarui bila ada perubahan kontrak.

## 7. UU PDP

- Kebijakan privasi (`docs/legal/kebijakan-privasi.md`) ditambah: data perangkat (token push, versi aplikasi, model HP untuk Sentry), lokasi hanya saat panic/absen, kamera hanya saat memindai/mengambil foto.
- Formulir **Keamanan Data** Google Play diisi sesuai tabel §3 (tidak ada penjualan data, enkripsi saat transit, permintaan hapus akun tersedia di aplikasi dan web).
- Hak akses & ekspor data: tombol di Pengaturan memanggil Edge Function `export-my-data` (sama dengan web) dan menyimpan file lewat lembar bagi Android.
