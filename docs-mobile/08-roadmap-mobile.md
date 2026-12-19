# 08 — Roadmap & Tugas Mobile

Dokumen induk: [`docs/08-roadmap-tasks.md`](../docs/08-roadmap-tasks.md). Tugas Capacitor di sana (T2.02, bagian native T2.09/T2.12) **digantikan** oleh tugas di bawah (M01). Tugas backend web yang sudah selesai tidak diulang.

## 1. Ringkasan fase

| Fase | Tema | Hasil yang bisa dipakai | Perkiraan* |
|---|---|---|---|
| **M0** | Fondasi | APK staging bisa login, tema & l10n, cek versi, Sentry, Worker edge staging hidup | 2–3 minggu |
| **M1** | Notifikasi & getar | Push masuk saat aplikasi tertutup, 4 kanal bergetar, kotak notifikasi, uji getar | 1–2 minggu |
| **M2** | Warga inti | Beranda, bayar IPL, kuitansi, pengumuman, kegiatan, keluarga, tamu, kirim darurat | 3–4 minggu |
| **M3** | Security | Alarm layar penuh, tangani panic, scan QR, tamu manual, absen, jadwal | 3 minggu |
| **M4** | Komunitas & pengurus ringan | Laporan, aset, UMKM, voting, CCTV, ringkasan kas, verifikasi bayar & persetujuan | 3 minggu |
| **M5** | Rilis | Uji perangkat, TalkBack, Play internal → produksi, pilot | 2 minggu |

\* 1 developer + AI Agent; panduan urutan, bukan komitmen. Status 2026-12-19: kerangka `mobile/` sudah ada (TM0.01, TM0.03–TM0.05 sebagian, TM1.02–TM1.04 sebagian; lihat kolom AC) dan Worker `satupagar-edge` (TM0.06) ditulis dan lulus test. Belum ada yang dibangun menjadi APK (mesin pengembangan belum punya JDK dan Android SDK) dan belum ada yang di-deploy.

## 2. Aturan & Definition of Done mobile

DoD umum `docs/08` §2 berlaku, ditambah:
1. `dart format` bersih, `flutter analyze` 0 isu, `flutter test` lulus; untuk Worker: `pnpm test`, `pnpm --dir workers/edge typecheck`, `pnpm lint`.
2. Layar baru: label TalkBack lengkap, target sentuh ≥ 48 dp, diuji pada skala teks 200% dan mode gelap.
3. Teks lewat `app_id.arb`; tanpa emoji; ikon Lucide.
4. Tidak ada rahasia di repo/APK; checklist `05-security-mobile.md` §6 untuk tugas rilis.
5. Perubahan perilaku dicatat di `docs-mobile/CHANGELOG-DOCS.md`.

Ukuran: **S** ≤ ½ hari, **M** 1–2 hari, **L** 3–5 hari.

## 3. Fase M0 — Fondasi

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| TM0.01 | Buat proyek `mobile/` (Flutter stable), lint ketat, struktur folder `02` §5, CI analyze/test | — | M | ✅ `flutter analyze` 0 isu, 48 test lulus, `.github/workflows/mobile.yml` (belum pernah jalan di GitHub) |
| TM0.02 | Flavor `staging`/`prod` (`applicationId`, nama, ikon), `--dart-define-from-file`, `google-services.json` per flavor 👤 | TM0.01 | M | Flavor, `applicationId` + `.staging`, nama, dan plugin Google Services bersyarat sudah dikonfigurasi di Gradle, **belum pernah dibangun** (tanpa JDK/SDK). Ikon peluncur per flavor belum |
| TM0.03 | Tema dari token (`03` §1–3), font dibundel, mode gelap, komponen dasar `SPButton`, `SPCard`, `StatusBadge`, `Money`, `DateText` | TM0.01 | L | Sebagian: token, `ColorScheme` terang/gelap, `StatusColors`, tema tombol/kartu/input sudah ada. Belum: font Plus Jakarta Sans (butuh berkas `.ttf`), komponen `SP*`, golden test |
| TM0.04 | l10n `app_id.arb` (salin kunci yang relevan dari `src/locales/id.json`), format rupiah/tanggal | TM0.01 | M | ✅ untuk layar yang ada + `format_test`; kunci lain ditambah per fitur |
| TM0.05 | Supabase client + secure storage + pemetaan error + router `go_router` dengan guard (sesi, aal2, peran, perumahan nonaktif) | TM0.03 | L | Sebagian: client, penyimpanan sesi terenkripsi, pemetaan error, guard (update/pemeliharaan/sesi/perumahan nonaktif) dengan test. Belum: guard aal2 dan menu per peran |
| TM0.06 | Worker `satupagar-edge` (TypeScript): `/healthz`, `/v1/app/config`, `/v1/push/test` | — | M | ✅ ditulis, 22 test lulus; deploy staging di TM0.08 |
| TM0.07 | Migration data `app_config` (`min_android_version_code`, `latest_android_version`) | — | S | pgTAP baca `authenticated` |
| TM0.08 | Deploy Worker staging (KV, secret, domain) sesuai `10-deploy-cloudflare.md` 👤 | TM0.06 | S | `curl /healthz` 200 dari domain staging |
| TM0.09 | Layar masuk, lupa sandi, atur sandi (App Links), kode rumah, MFA TOTP, layar perumahan nonaktif | TM0.05 | L | Alur `06` §1–2 lulus di integration test |
| TM0.10 | Cek versi & pemeliharaan saat start (gagal-terbuka) | TM0.06, TM0.09 | S | ACM00.1 |
| TM0.11 | Sentry tanpa PII, simbol R8 | TM0.01 | S | Crash uji muncul tanpa email/HP |
| TM0.12 | `assetlinks.json` di Pages untuk host perumahan + intent filter App Links 👤 (sidik SHA-256 Play App Signing) | TM0.02 | S | `adb shell pm get-app-links` terverifikasi |

## 4. Fase M1 — Notifikasi & getar

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| TM1.01 | Proyek Firebase staging & prod, aplikasi Android terdaftar per flavor, service account FCM terpisah untuk Worker 👤 | TM0.02 | S | `google-services.json` tersedia |
| TM1.02 | `channels.dart`: buat 4 kanal (`09` §3) saat start; test pola sama dengan `workers/edge/src/channels.ts` | TM0.01 | S | ✅ kode + `channels_contract_test`; tampil di Setelan HP belum diperiksa di perangkat |
| TM1.03 | `PushService`: izin (setelah penjelasan), `getToken`, `onTokenRefresh` → `register_device_token`; logout → `unregister_device_token` | TM1.01, TM0.09 | M | Baris `device_tokens` platform `android` muncul |
| TM1.04 | Tampilan & ketukan: `onMessage` (foreground show di kanal sama), `onMessageOpenedApp`, `getInitialMessage`, aksi notifikasi, anti-duplikat `notification_id`, validasi `link` | TM1.03 | M | ACM01.1; link absolut ditolak (unit test) |
| TM1.05 | Backend: `_shared/fcm.ts` + `send-push` mengirim `channel_id` dan panic data-only untuk Android (`07` §4) | TM1.02 | M | ✅ `fcm.test.ts` (12 test) termasuk kontrak ID dengan Worker; web tidak berubah. Belum dicoba ke HP sungguhan |
| TM1.06 | Kotak notifikasi (keyset), lonceng + Realtime, tandai dibaca, preferensi per kategori | TM1.03 | M | Kategori wajib tidak bisa dimatikan |
| TM1.07 | Pengaturan → "Uji notifikasi & getar" per kanal (`POST /v1/push/test`), status kanal Android, tautan ke Setelan | TM1.02, TM0.08 | S | ACM01.2, ACM01.3 |

## 5. Fase M2 — Warga inti

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| TM2.01 | Navigasi bawah warga + bilah atas dengan tombol Darurat | TM0.05 | S | Sebagian: navigasi bawah (Beranda, Tagihan, Lainnya) dengan cabang terpisah per tab (`resident_shell.dart`). Belum: tombol Darurat di bilah atas (menunggu TM2.09), menu mengikuti peran dan D43, tab Tamu dan Notifikasi |
| TM2.02 | Beranda warga (ringkasan tagihan, security bertugas, pengumuman, kegiatan) + cache offline | TM2.01 | M | Sebagian: sapaan, ringkasan saldo rumah, dan tagihan yang harus dibayar lebih dulu (aturan sama dengan web, `pickNextBillToPay`). Belum: security bertugas, pengumuman, kegiatan, cache offline (NFRM-04) |
| TM2.03 | Tagihan, riwayat, cicilan (D60), bayar di muka & batal (D51) | TM2.01 | L | Sebagian: saldo rumah, daftar tagihan (status + ikon + label, cicilan terlihat, label dibaca sebagai rupiah), muat lebih banyak, pilih rumah, tarik untuk menyegarkan, 20 test. Belum: riwayat pembayaran, memilih cicilan, bayar di muka dan batalkan |
| TM2.04 | Bayar: rekening sesuai jenis (D66), salin + haptic, foto/galeri + kompres, unggah, `submit_payment` idempoten | TM2.03 | L | Retry memakai `client_request_id` sama |
| TM2.05 | Kuitansi (tampil + bagikan PDF dari web/Edge) dengan `FLAG_SECURE` di detail | TM2.03 | S | |
| TM2.06 | Pengumuman & kegiatan (RSVP, klub D67) | TM2.01 | M | |
| TM2.07 | Keluarga: lihat, ajukan/ajukan ulang, undang anggota; identitas lewat RPC saja | TM2.01 | L | NIK tidak tersimpan (test) |
| TM2.08 | Tamu warga: buat kartu, bagikan, batalkan, riwayat, izinkan/tolak (layar & aksi notifikasi) | TM1.04 | L | `06` §5 |
| TM2.09 | Tombol darurat: tahan 3 s + getar, alternatif ketuk, pilih jenis 5 s, batal 10 s, status Realtime, GPS opsional, mode offline | TM2.01 | L | AC07.4 via `SemanticsService.announce`; BRM07.2 |

## 6. Fase M3 — Security

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| TM3.01 | Mode security (tema gelap, tab besar ≥ 56 dp) | TM2.01 | M | |
| TM3.02 | **Alarm panic native**: background handler, notifikasi `panic_v1` full-screen + insistent + `USAGE_ALARM`, layar alarm di atas layar kunci, hentikan saat ack/batal | TM1.05 | L | ACM07.1 diukur di perangkat (catat di `09` §8) |
| TM3.03 | Onboarding alarm security (izin, layar penuh, baterai per merek, DND opsional, uji alarm) | TM3.02, TM1.07 | M | `06` §7 |
| TM3.04 | Detail panic: denah/peta, telepon pengirim, "Saya menuju lokasi", "Saya juga membantu", selesai/alarm palsu | TM3.02 | M | Ack pertama menang (pesan jelas bila kalah) |
| TM3.05 | Pindai QR (`mobile_scanner`, senter) + kode 6 angka + check-in/out | TM3.01 | M | Alternatif input manual |
| TM3.06 | Tamu tanpa QR, kurir cepat, keputusan security, daftar tamu di dalam | TM3.05 | M | |
| TM3.07 | Absen mulai/selesai (selfie + GPS), jadwal & tukar shift | TM3.01 | M | Foto ≤ 1 MB |

## 7. Fase M4 — Komunitas & pengurus ringan

| ID | Tugas | Dep | Ukuran |
|---|---|---|---|
| TM4.01 | Laporan warga (foto, status, rating) | TM2.01 | M |
| TM4.02 | Pinjam aset & ketersediaan | TM2.01 | M |
| TM4.03 | UMKM katalog + tombol WhatsApp (D61), iklan aktif | TM2.01 | M |
| TM4.04 | Voting (rahasia, kuorum, delegasi) | TM2.01 | M |
| TM4.05 | CCTV: daftar kamera, pratinjau HLS (`video_player`) maks 2 sekaligus (D59), embed lewat WebView | TM2.01 | M |
| TM4.06 | Ringkasan kas warga | TM2.01 | S |
| TM4.07 | Pengurus cepat: verifikasi pembayaran (lencana AI D46), persetujuan (D52/D55), verifikasi KK — wajib aal2 | TM0.09 | L |

## 8. Fase M5 — Rilis

| ID | Tugas | Dep | Ukuran |
|---|---|---|---|
| TM5.01 | Matriks uji perangkat `09` §8 (Android 10/13/14/15 + Xiaomi/Oppo/Vivo) 👤 | M3 | M |
| TM5.02 | Audit TalkBack + skala teks 200% per layar, catat di `docs/a11y-audit.md` | M4 | M |
| TM5.03 | Play Console: listing, formulir Keamanan Data, deklarasi full-screen intent, internal testing 👤 | TM0.12 | M |
| TM5.04 | Pilot 1 RT (≥ 3 warga lansia + semua security) 2 minggu | TM5.01 | — |
| TM5.05 | Rilis bertahap produksi (10% → 50% → 100%), naikkan `min_android_version_code` bila perlu | TM5.04 | S |

## 9. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| HP merek tertentu (Xiaomi, Oppo, Vivo, Realme) menunda push saat aplikasi dimatikan | Alarm terlambat | Onboarding baterai per merek, uji di matriks, tetap ada telepon pos sebagai cadangan |
| Google Play menolak izin full-screen intent otomatis | Security tidak dapat layar penuh | Minta izin lewat Setelan (Android 14+), notifikasi heads-up + suara alarm tetap jalan |
| Pengguna mematikan getar/kanal di Setelan | Tidak bergetar | Status kanal di Pengaturan aplikasi + banner untuk `panic_v1` |
| Kontrak kanal tidak sama di 3 tempat | Getar salah/tidak ada | Test pola di Worker, Edge Function, dan Dart |
| Paket gratis Workers dilewati (100 rb request/hari) | Config/push uji gagal | Aplikasi gagal-terbuka; naik ke Workers Paid $5 bila perlu |
