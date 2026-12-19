# 01 — PRD Aplikasi Mobile (Flutter, Android)

Dokumen induk: [`docs/01-prd.md`](../docs/01-prd.md). Fitur F00–F20, aturan bisnis (BR), dan acceptance criteria (AC) di sana **tetap berlaku** untuk mobile. Dokumen ini hanya menambahkan cakupan, perilaku khusus perangkat, dan AC mobile (`BRMxx`, `ACMxx`).

## 1. Tujuan

1. Memberi warga dan security aplikasi Android yang terasa native, ringan di HP menengah, dan **andal untuk notifikasi**: tagihan, tamu, pengumuman, dan terutama alarm darurat.
2. Menggantikan rencana APK Capacitor (M01) tanpa mengubah backend: data, aturan, dan alur tetap sama dengan web.
3. Notifikasi selalu **berbunyi dan bergetar** sesuai jenisnya (M06), termasuk saat aplikasi tertutup.

### Non-goals
- Menulis ulang backend atau logika bisnis di Dart/Worker.
- Menyamakan seluruh layar admin web di mobile (M12).
- Aplikasi iOS native pada fase ini (M13).

### Ukuran keberhasilan
| Metrik | Target |
|---|---|
| Alarm panic sampai ke HP security bertugas | ≤ 5 detik p95 (NFR-03), diukur di perangkat nyata |
| Push non-darurat diterima saat aplikasi tertutup | ≥ 95% dalam 1 menit pada perangkat uji (di luar mode hemat baterai agresif) |
| Crash-free sessions | ≥ 99,5% (Sentry) |
| Warga lansia pilot bisa bayar IPL tanpa bantuan | ≥ 2 dari 3 (sama dengan pilot web) |

## 2. Pengguna di mobile

| Persona (dari `docs/01` §2.1) | Pemakaian utama di mobile |
|---|---|
| Bu Sari, kepala KK, 58 th | Lihat & bayar IPL, kuitansi, pengumuman, tombol darurat. Butuh teks besar (dukung skala teks sistem hingga 200%) |
| Mas Dimas, warga, 32 th | Daftarkan tamu & kurir, izinkan tamu dari notifikasi, laporan |
| Pak Joko, Security | Alarm layar penuh, "Saya menuju lokasi", scan QR tamu, absen shift. Tombol ≥ 56 dp, tema gelap bawaan |
| Pak Rudi, Ketua RT | Notifikasi verifikasi KK, terima alarm, statistik RT ringkas |
| Pak Hendra, Bendahara | Notifikasi + verifikasi pembayaran cepat dari HP; laporan tetap di laptop |

Peran dan RBAC sama persis dengan `docs/01` §2.2. Menu mobile mengikuti klaim JWT (`roles`) dan `get_page_access_overrides()` (D43) seperti sidebar web.

## 3. Cakupan per fase

| Fase | Fitur `docs/01` | Isi di mobile |
|---|---|---|
| **M0 Fondasi** | F00, F11 | Proyek Flutter, flavor, tema, l10n, login/lupa sandi/atur sandi (deep link), MFA TOTP, cek versi & pemeliharaan, Sentry |
| **M1 Notifikasi** | F00 notifikasi | FCM, 4 kanal bergetar, registrasi token, buka notifikasi ke layar yang benar, kotak notifikasi + realtime, preferensi, push uji |
| **M2 Warga inti** | F01 (baca + undang), F08, F12, F07 (kirim), F14 (warga), F20 | Beranda, tagihan + bayar (unggah bukti, cicilan D60), kuitansi, pengumuman, kegiatan, keluarga, tamu (buat & bagikan QR), tombol darurat |
| **M3 Security** | F07 (terima), F09, F14 (petugas) | Mode security: alarm layar penuh, tangani/selesai, scan QR + kode 6 angka, tamu manual & kurir, absen selfie + GPS, jadwal |
| **M4 Komunitas & pengurus ringan** | F03, F04, F05, F06, F17, F02 ringkas, F12 verifikasi | Laporan warga, pinjam aset, CCTV, UMKM, voting, ringkasan kas; pengurus: verifikasi pembayaran, persetujuan (D52), verifikasi KK |
| **M5 Rilis** | — | Play Console, uji perangkat, TalkBack, pilot, rilis bertahap |

Di luar cakupan mobile (tetap web): struktur RT/blok, tarif & komponen IPL, laporan kas & ekspor, RBAC & peran kustom, matriks persetujuan (pengaturan), audit, vendor, maintenance, dokumen (unggah), konsol platform.

## 4. Kebutuhan khusus mobile

### F00 — Akun & sesi
- **BRM00.1** Login email + kata sandi (Supabase Auth). Tautan "Lupa sandi" dan "Atur sandi" dari email membuka aplikasi lewat App Links `https://<slug>.satupagar.web.id/atur-sandi` bila terpasang, bila tidak membuka web.
- **BRM00.2** Akun dengan peran pengurus wajib `aal2`: setelah login, bila faktor TOTP ada dan sesi `aal1`, tampilkan layar kode 6 digit sebelum menu pengurus. Pendaftaran faktor MFA tetap di web (cukup sekali).
- **BRM00.3** Sesi bertahan (refresh token) dan disimpan terenkripsi (M09). Kunci aplikasi dengan biometrik/PIN perangkat bersifat opsional (Pengaturan → Keamanan).
- **BRM00.4** Area pengurus mengunci otomatis setelah 30 menit tanpa aktivitas (cermin `docs/05` §2), dibuka lagi dengan biometrik atau kata sandi.
- **BRM00.5** Perumahan nonaktif (D42): tampilkan layar "Perumahan sedang dinonaktifkan" dan jangan memanggil data domain.
- **BRM00.6** Saat start, aplikasi membaca `GET /v1/app/config` (Worker). Versi < minimum → layar wajib perbarui (tombol ke Play Store). Ada pesan pemeliharaan → layar pemeliharaan, tombol darurat tetap menampilkan nomor pos. Gagal memuat → lanjut normal (gagal-terbuka).

### Notifikasi (M1)
- **BRM01.1** Saat pertama dibuka aplikasi membuat kanal `panic_v1`, `security_v1`, `billing_v1`, `general_v1` dengan pola getar dari dok 09. Semua bergetar (M06).
- **BRM01.2** Android 13+: minta izin notifikasi **setelah** layar penjelasan singkat (bukan saat aplikasi baru dibuka). Bila ditolak, banner di beranda dengan tombol ke Setelan.
- **BRM01.3** Token FCM didaftarkan lewat RPC `register_device_token(p_token, 'android', p_app_version)` setiap login dan setiap `onTokenRefresh`; dihapus lewat `unregister_device_token` saat logout.
- **BRM01.4** Menyentuh notifikasi membuka rute `data.link` (mis. `/tagihan`, `/tamu/{id}`) dan menandai dibaca (`mark_notification_read`).
- **BRM01.5** Saat aplikasi terbuka, push juga tampil sebagai notifikasi sistem (getar tetap terasa) dan lonceng bertambah lewat Realtime `notifications:{user_id}`.
- **BRM01.6** Pengaturan → Notifikasi: preferensi per kategori (tabel `notification_preferences`, sama dengan web), tombol "Uji notifikasi & getar" per kanal (`POST /v1/push/test`), dan tautan ke pengaturan kanal Android.
- **BRM01.7** Kategori yang tidak bisa dimatikan di web (pengingat jatuh tempo, panic) juga tidak bisa dimatikan di preferensi aplikasi; pengguna tetap bisa mematikannya di Setelan Android (di luar kendali aplikasi), dan aplikasi menampilkan peringatan bila kanal `panic_v1` dimatikan.

### F07 — Darurat
- **BRM07.1** Tombol darurat selalu terlihat di bilah atas area warga (D39) dan di bottom bar mode security. Aktivasi: tahan 3 detik dengan lingkaran progres **dan getar bertahap**; alternatif aksesibel: ketuk → dialog konfirmasi (BR07.2).
- **BRM07.2** Tanpa koneksi: tampilkan nomor pos security + tombol telepon (NFR-09); jangan antrekan panic diam-diam.
- **BRM07.3** HP penerima (security, Ketua RT, lalu seluruh perumahan di T+10 detik, D44) menampilkan notifikasi kanal `panic_v1`: suara alarm berulang, getar panjang berulang, tampil di layar kunci. Untuk akun security/koordinator: layar penuh (full-screen intent) bila izin diberikan.
- **BRM07.4** Alarm berhenti saat notifikasi disentuh, tombol "Saya menuju lokasi"/"Saya juga membantu" ditekan, atau status kejadian berubah (Realtime `panic:{estate_id}`).
- **BRM07.5** Onboarding akun security di APK: izin notifikasi, full-screen intent (Android 14+), pengecualian optimasi baterai (dengan alasan), opsional akses Jangan Ganggu, lalu **uji alarm** (`POST /v1/push/test {"channel":"panic"}`) yang wajib dilihat dan dirasakan petugas.

### F14 — Tamu
- **BRM14.1** Warga membuat kartu tamu dan membagikan tautan `/g/{token}` lewat lembar bagi Android (WhatsApp dll.).
- **BRM14.2** Security memindai QR dengan kamera (`mobile_scanner`, ML Kit) atau mengetik kode 6 angka. Lampu senter dapat dinyalakan dari layar pindai.
- **BRM14.3** Notifikasi `visitor.awaiting` di kanal `security_v1` menampilkan aksi **Izinkan** / **Tolak** langsung dari notifikasi.

### F12 — Bayar IPL
- **BRM12.1** Unggah bukti dari kamera atau galeri; gambar dikompres ≤ 1600 px sisi terpanjang, JPEG/WebP ≤ 5 MB sebelum unggah (batas bucket `payment-proofs`).
- **BRM12.2** Nomor rekening tujuan bisa disalin dengan satu ketukan (umpan balik getar ringan + toast "Disalin").

## 5. Acceptance criteria mobile

- **ACM01.1** Given aplikasi ditutup dari daftar aplikasi terbaru, when tagihan terbit, then HP berbunyi dan bergetar dengan pola `billing_v1` dalam ≤ 1 menit, dan menyentuhnya membuka `/tagihan`.
- **ACM01.2** Given kanal `general_v1` dimatikan pengguna di Setelan, then aplikasi tidak memaksa menyalakannya; layar Pengaturan Notifikasi menunjukkan statusnya "Dimatikan di Setelan Android".
- **ACM01.3** Given pengguna menekan "Uji getar" kanal Tagihan, then dalam ≤ 10 detik HP menerima notifikasi uji di kanal `billing_v1`; tekan ke-4 dalam 10 menit menampilkan "Terlalu sering, coba lagi nanti".
- **ACM07.1** Given HP security terkunci dan aplikasi tidak berjalan, when warga mengirim panic, then layar penuh alarm muncul, suara berbunyi walau mode senyap, dan getar berulang sampai petugas menyentuh, dalam ≤ 5 detik p95 (catat per model di matriks dok 09).
- **ACM07.2** Given panic dibatalkan pada detik ke-6, then HP warga lain tidak bergetar sama sekali (cermin AC07.2).
- **ACM00.1** Given `min_android_version_code` = 12 dan APK versi 11, then aplikasi hanya menampilkan layar "Perbarui aplikasi" (tombol Darurat tetap menampilkan nomor pos).

## 6. NFR mobile (tambahan `docs/01` §4)

| Kode | Kebutuhan |
|---|---|
| NFRM-01 | Android 8.0 (API 26) ke atas; target API sesuai syarat Google Play saat rilis |
| NFRM-02 | Cold start ≤ 2,5 s di HP menengah (setara Moto G Power); ukuran unduhan Play ≤ 25 MB (App Bundle, split per ABI) |
| NFRM-03 | 60 fps di daftar panjang (paginasi keyset, `ListView.builder`) |
| NFRM-04 | Offline baca: tagihan, kuitansi, pengumuman, kartu tamu QR terakhir tersimpan (tanpa NIK, tanpa bukti bayar) |
| NFRM-05 | TalkBack: semua kontrol berlabel, urutan fokus logis, target sentuh ≥ 48 dp (security ≥ 56 dp), dukung skala teks 200% tanpa terpotong |
| NFRM-06 | Baterai: tanpa layanan latar belakang terus-menerus; andalkan FCM prioritas tinggi hanya untuk darurat & tamu |
| NFRM-07 | Crash & error ke Sentry tanpa PII (`sendDefaultPii: false`, scrub `nik`, `phone`, `email`) |
