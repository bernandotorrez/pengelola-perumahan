# 01 — Product Requirements Document (PRD)

> Bagian dari set dokumen di `docs/README.md`. Nama tabel/RPC merujuk ke `04-database-schema.md` dan `07-api-backend.md`.

---

## 1. Latar Belakang & Tujuan

Administrasi KIR 2 saat ini berjalan lewat grup WhatsApp, spreadsheet bendahara, transfer + kirim bukti via chat, dan buku tamu kertas. Akibatnya:

- Bendahara mencocokkan ratusan bukti transfer secara manual setiap bulan; tunggakan sulit dilacak.
- Pengumuman tenggelam di chat; warga baru tidak tahu informasi lama.
- Data warga tersebar, tidak ada angka pasti jumlah KK/jiwa per RT.
- Keadaan darurat bergantung pada telepon ke pos yang belum tentu diangkat.

**Tujuan produk** (alasan pengurus: aplikasi sendiri agar **bisa custom** sesuai alur KIR 2):

| # | Tujuan | Ukuran keberhasilan (6 bulan setelah go-live) |
|---|---|---|
| G1 | Bendahara tidak lagi mencocokkan bukti via WhatsApp | ≥ 90% pembayaran IPL masuk lewat aplikasi; verifikasi rata-rata < 2 hari |
| G2 | Transparansi keuangan | Laporan kas bulanan terbit otomatis paling lambat tanggal 5 bulan berikutnya |
| G3 | Data warga lengkap & akurat | ≥ 85% rumah punya KK terverifikasi |
| G4 | Respons darurat cepat | Median waktu panic → "security menuju lokasi" < 2 menit |
| G5 | Informasi sampai ke warga | ≥ 70% kepala KK membuka pengumuman penting dalam 48 jam |
| G6 | Mudah dipakai semua umur | Skor SUS ≥ 75 dari uji dengan 10 warga (termasuk ≥ 3 warga berusia 55+) |

### Non-goals (bukan tujuan)
- Bukan marketplace/e-commerce (UMKM hanya direktori).
- Bukan aplikasi akuntansi lengkap (tidak ada jurnal ganda, pajak, neraca).
- Bukan aplikasi kependudukan resmi Dukcapil — tidak ada unggah KTP/KK, tidak ada integrasi Dukcapil.
- Bukan media sosial/chat (tidak ada chat antar-warga; komentar hanya di laporan/voting).
- Bukan sistem VMS/NVR CCTV (fase awal hanya menautkan Hik-Connect).

### Anti-goals (gagal walau secara teknis jalan)
- Warga lansia tidak bisa membayar IPL tanpa bantuan → gagal.
- Data NIK bocor atau bisa dilihat selain Ketua RT terkait → gagal total.
- Panic button pernah tidak sampai ke security yang sedang bertugas → gagal total.
- Pilihan voting seseorang bisa diketahui pengurus → gagal.
- Pengurus harus kembali ke Excel/WhatsApp karena fitur kurang fleksibel → gagal.

---

## 2. Pengguna & Peran

### 2.1 Persona
| Persona | Gambaran | Kebutuhan utama | Perangkat |
|---|---|---|---|
| **Bu Sari, kepala KK, 58 th** | Jarang pakai aplikasi selain WhatsApp & m-banking | Bayar IPL mudah, teks besar, tidak takut salah tekan | Android menengah |
| **Mas Dimas, warga, 32 th** | Kerja kantoran, sering pesan ojol/kurir | Daftarkan tamu cepat, notifikasi paket/tamu | Android/iPhone (web) |
| **Pak Hendra, Bendahara** | Sibuk, mengurus dari laptop malam hari | Verifikasi massal, laporan siap cetak | Laptop + HP |
| **Pak Rudi, Ketua RT 03** | Menjaga data warga RT-nya | Verifikasi warga baru, statistik RT, surat pengantar | HP |
| **Pak Joko, Security** | Shift malam, sarung tangan, cahaya redup | Alarm jelas, tombol besar, scan QR cepat | Android (APK) |
| **Bu Ani, Sekretaris** | Menyusun pengumuman, rapat, notulen | Editor mudah, target audiens, arsip dokumen | Laptop |

### 2.2 Peran (RBAC)
Satu akun bisa punya **banyak peran** (mis. Ketua RT juga warga). Peran disimpan di `user_roles` dengan cakupan opsional `rt_id`.

| Kode peran | Nama | Cakupan |
|---|---|---|
| `super_admin` | Admin Sistem (biasanya Ketua RW / pengurus TI) | Seluruh perumahan; kelola peran, pengaturan |
| `ketua_rw` | Ketua RW / Ketua Paguyuban | Seluruh perumahan (baca semua, setujui) |
| `ketua_rt` | Ketua RT | RT tertentu (`rt_id` wajib) |
| `bendahara` | Bendahara | Seluruh perumahan (keuangan terpusat, D24); bisa dipegang > 1 orang |
| `sekretaris` | Sekretaris | Perumahan |
| `koordinator_security` | Koordinator Security | Jadwal & data security |
| `security` | Petugas Security | Operasional keamanan |
| `warga` | Warga (punya akun & tercatat di KK terverifikasi) | Data sendiri & rumahnya |

> `warga` tidak di-assign manual: otomatis dimiliki setiap akun yang terhubung ke `residents` aktif di KK terverifikasi. Hak kepala KK ditentukan dari `residents.relationship = 'kepala_keluarga'` (atau `households.head_resident_id`).

### 2.3 Matriks Izin Ringkas
Legenda: **K** = kelola penuh (CRUD), **S** = setujui/verifikasi, **L** = lihat, **Ls** = lihat milik sendiri/rumahnya, **—** = tidak ada akses. *(RT)* = terbatas RT-nya.

| Modul | super_admin | ketua_rw | ketua_rt | bendahara | sekretaris | koord_sec | security | warga (kepala KK) | warga (anggota) |
|---|---|---|---|---|---|---|---|---|---|
| Struktur RT/Blok/Rumah | K | L | L (RT) | L | L | L | L (nama blok/nomor) | — | — |
| Data warga & KK | K (tanpa NIK) | L | S + K (RT) | L (nama/unit) | L | — | L (nama & unit, utk tamu) | K (KK sendiri) | Ls |
| Buka NIK/No. KK | — | — | ✅ (RT, ber-log) | — | — | — | — | Tulis saja | — |
| Tagihan & pembayaran | L | L | L (RT) | K + S | — | — | — | Ls + bayar | Ls |
| Kas & laporan | L | L | L ringkas | K | L | — | — | L ringkas | L ringkas |
| Dasbor kepatuhan | L | L | L (RT) | L | — | — | — | — | — |
| Laporan warga | K | K | K (RT) | — | K | — | L (kategori keamanan) | Buat + Ls | Buat + Ls |
| Aset & peminjaman | K | S | S | — | K | — | — | Ajukan + Ls | Ajukan + Ls |
| CCTV | K | L | L | L | L | L | L | L (publik) | L (publik) |
| UMKM | K | S | — | — | S | — | — | K (usaha sendiri) | K (usaha sendiri) |
| Panic | L + tutup | L + tutup | Terima (RT) | — | — | L + tutup | Terima + tangani | Kirim + terima (blok) | Kirim + terima (blok) |
| Pengumuman | K | K | K (audiens RT) | — | K | K (kategori keamanan) | L | L | L |
| Jadwal security | L | L | — | — | — | K | Ls + absen + tukar | — | — |
| Rapat pengurus | K | K | L/RSVP | L/RSVP | K | L/RSVP | — | — | — |
| Kegiatan warga | K | K | K (RT) | — | K | — | L | L + RSVP | L + RSVP |
| Tamu | L | L | L (RT) | — | — | L | K (check-in/out) | Daftarkan + Ls | Daftarkan + Ls |
| Maintenance & fasilitas | K | S | Buat tiket | L biaya | K | — | Buat tiket | — | — |
| Vendor | K | L | — | L | K | — | — | — | — |
| Voting | K | K | Buat (RT) | — | K | — | — | Pilih | Pilih (jika delegasi) |
| Dokumen | K | L | L sesuai akses | L sesuai akses | K | — | — | L (publik warga) | L (publik warga) |
| Pengaturan & peran | K | L | — | Tarif IPL | — | — | — | — | — |

Detail implementasi izin = RLS di `05-security.md`.

---

## 3. Fitur

Penomoran **F01–F20 mengikuti urutan permintaan pengurus**; F00 = fitur lintas modul. Setiap fitur: *user story* (US), *aturan bisnis* (BR), *acceptance criteria* (AC) dalam format Given/When/Then ringkas. Fase merujuk ke `08-roadmap-tasks.md`.

> **Catatan penamaan status:** di PRD ini status & kategori ditulis dengan **label Indonesia** (mis. `lunas`, `menunggu_verifikasi`). Di database, nilai enum memakai **bahasa Inggris** (mis. `paid`, `pending_verification`). Pemetaan resmi enum ↔ label UI ada di `04-database-schema.md` §2 — gunakan tabel itu, jangan menebak.

### F00 — Autentikasi, Onboarding, Profil, Notifikasi (Fase 0–1)

**US**
- Sebagai calon warga, saya mendaftar dengan **kode undangan rumah** agar akun terhubung ke rumah saya.
- Sebagai kepala KK, saya mengundang anggota keluarga lewat tautan/kode agar mereka punya akun sendiri.
- Sebagai pengurus (Admin Sistem atau Ketua RT), saya mendaftarkan akun warga yang kesulitan mendaftar sendiri, lalu mengirim tautan atur kata sandi lewat WhatsApp agar warga membuat kata sandinya sendiri.
- Sebagai pengguna, saya menerima notifikasi (dalam aplikasi; push mulai Fase 2) untuk hal yang relevan.

**BR**
- BR00.1 Setiap rumah punya kode undangan 8 karakter (huruf besar & angka, tanpa karakter ambigu `0 O 1 I L`), dibuat super_admin/ketua_rt, disimpan sebagai hash; bisa dibuat ulang (kode lama hangus).
- BR00.2 Pendaftar via kode rumah menjadi **calon kepala KK**: mengisi data KK → status KK `pending_verification` → Ketua RT dari RT rumah itu memverifikasi (setujui/tolak + alasan). Selama pending, pengguna hanya bisa melihat layar "Menunggu verifikasi" + pengumuman publik.
- BR00.3 Jika rumah sudah punya KK aktif terverifikasi, pendaftar baru via kode rumah ditandai sebagai **KK tambahan** (mis. penyewa baru / keluarga kedua) dan Ketua RT memutuskan: KK baru menggantikan KK lama (KK lama di-nonaktifkan, `move_out_date` diisi) atau keduanya aktif.
- BR00.4 Undangan anggota: kepala KK membuat undangan untuk `residents` tertentu (yang usia ≥ 13 tahun); tautan berlaku 7 hari, sekali pakai. Anggota yang daftar via undangan anggota **tidak** perlu verifikasi RT lagi.
- BR00.5 Persetujuan pemrosesan data pribadi (UU PDP) wajib dicentang saat daftar; versi kebijakan & waktu persetujuan disimpan (`profiles.privacy_consent_version`, `privacy_consent_at`).
- BR00.6 Pengurus & bendahara wajib MFA TOTP sebelum bisa membuka menu pengurus (cek `aal2`).
- BR00.8 **Pendaftaran oleh pengurus (D63).** Admin Sistem (semua RT) atau Ketua RT (RT-nya), dengan aal2, mengisi rumah, nama kepala KK, email, nomor WhatsApp, dan status hunian. Akun dibuat sebagai kepala KK **terverifikasi** (tanpa verifikasi kedua); rumah yang sudah punya KK aktif ditolak. NIK, No. KK, dan anggota keluarga dilengkapi warga sendiri.
- BR00.9 Pengurus tidak menetapkan dan tidak melihat kata sandi. Warga mengatur sendiri lewat tautan khusus **sekali pakai, berlaku 72 jam**; pengurus dapat membuat ulang tautan untuk warga yang belum aktif (tautan lama hangus). Tautan dikirim lewat tombol WhatsApp (`wa.me` dengan pesan Indonesia siap kirim: sapaan, nama perumahan, tautan, masa berlaku) atau disalin.
- BR00.10 Pada halaman aktivasi warga mencentang persetujuan Kebijakan Privasi (BR00.5) sebelum kata sandi disimpan, lalu langsung masuk.
- BR00.7 Pusat notifikasi: daftar notifikasi, tandai dibaca, preferensi notifikasi per kategori (kecuali **panic** & **tagihan jatuh tempo** yang tidak bisa dimatikan).

**AC**
- AC00.1 Given kode rumah valid, when pengguna daftar & isi KK, then KK berstatus `pending_verification` dan Ketua RT terkait menerima notifikasi.
- AC00.2 Given kode salah 5× dalam 15 menit dari IP/akun yang sama, then pendaftaran via kode dikunci 15 menit.
- AC00.3 Given akun pengurus tanpa MFA, when membuka `/admin/*`, then diarahkan ke layar setup MFA.
- AC00.5 Given Ketua RT RT-1 mendaftarkan warga di rumah RT-1 dengan aal2, then KK `verified`, warga menjadi kepala KK, pengurus menerima tautan sekali pakai; Ketua RT RT-2, Sekretaris, atau sesi aal1 ditolak.
- AC00.6 Given tautan aktivasi yang sudah dipakai, kedaluwarsa, atau sudah diganti tautan baru, when warga membukanya, then halaman "Tautan tidak berlaku" tanpa mengubah akun.
- AC00.4 Given pengguna menghapus akun, then data pribadi dianonimkan sesuai `05-security.md` §9, riwayat keuangan rumah tetap ada.

### F01 — Data Warga & Keluarga (tanpa unggah KTP/KK) (Fase 1)

**US**
- Sebagai kepala KK, saya mengisi & memperbarui data anggota keluarga.
- Sebagai Ketua RT, saya melihat, memverifikasi, dan mengoreksi data warga RT saya, termasuk membuka NIK untuk surat pengantar.
- Sebagai super_admin, saya mengelola struktur RT → Blok → Rumah.

**Data per anggota (residents):** nama lengkap, nama panggilan (opsional), hubungan dalam keluarga, jenis kelamin, tanggal lahir, nomor HP (opsional), agama (opsional), pekerjaan (opsional), status tinggal, NIK (opsional, terenkripsi), status aktif, tanggal masuk/keluar.

**Hubungan (`relationship`):** `kepala_keluarga`, `suami`, `istri`, `anak`, `menantu`, `cucu`, `orang_tua`, `mertua`, `saudara`, `famili_lain`, `asisten_rumah_tangga`, `lainnya`.
**Status tinggal (`residency_status`):** `tetap` (pemilik/penghuni tetap), `kontrak` (penyewa), `ikut_tinggal` (keluarga menumpang), `sementara` (< 6 bulan, mis. tamu lama/pekerja).
**Status hunian rumah (`units.occupancy_status`):** `dihuni_pemilik`, `dikontrakkan`, `kosong`, `renovasi`, `belum_serah_terima`.

**BR**
- BR01.1 Tidak ada fitur unggah foto KTP/KK di mana pun di aplikasi.
- BR01.2 NIK: 16 digit angka, validasi format (digit 7–12 = tanggal lahir DDMMYY; perempuan DD+40) → peringatan (bukan blokir) jika tidak cocok dengan tanggal lahir. Setelah disimpan, NIK hanya tampil tersamar `3275••••••••0012` bagi semua orang termasuk kepala KK yang mengisinya. Hanya **Ketua RT dari RT rumah tersebut** dengan sesi `aal2` yang bisa membuka NIK lengkap, wajib mengisi alasan (pilihan: Surat pengantar, Verifikasi data, Permintaan kelurahan, Lainnya + teks), dan setiap pembukaan tercatat di `sensitive_access_logs`.
- BR01.3 NIK yang sama tidak boleh aktif di dua KK berbeda (cek lewat `nik_hash`); jika terjadi → tolak dengan pesan "NIK sudah terdaftar di rumah lain, hubungi Ketua RT".
- BR01.4 Perubahan data anggota oleh kepala KK langsung berlaku (tidak perlu verifikasi ulang), kecuali: menambah/menghapus **kepala keluarga**, mengubah status tinggal ke/dari `kontrak` → perlu verifikasi Ketua RT.
- BR01.5 Warga pindah: kepala KK atau Ketua RT menandai KK "pindah" (isi tanggal) → akun anggota kehilangan akses rumah (tetap bisa login, melihat riwayat pembayaran pribadinya selama 12 bulan, lalu dianonimkan).
- BR01.6 Pemilik rumah yang tidak tinggal di rumah (rumah dikontrakkan) dicatat di `unit_owners` (nama, HP, akun opsional) — pemilik bukan `residents` kecuali juga tinggal.

**AC**
- AC01.1 Given kepala KK menambah anak usia 5 tahun tanpa NIK, then tersimpan tanpa error; jumlah jiwa rumah bertambah.
- AC01.2 Given Ketua RT 03 membuka NIK warga RT 05, then ditolak (403) dan percobaan tercatat.
- AC01.3 Given Ketua RT membuka NIK, then log berisi aktor, resident, alasan, waktu, IP/user-agent dan NIK tampil maksimal 60 detik sebelum otomatis disamarkan kembali.
- AC01.4 Daftar warga (pengurus) bisa difilter RT, blok, status tinggal, status verifikasi; dicari berdasarkan nama/nomor rumah; ekspor Excel **tanpa** NIK.

### F02 — Keuangan & Laporan Bendahara (Fase 1)

**US**
- Sebagai bendahara, saya mencatat pemasukan & pengeluaran kas beserta nota, dan menghasilkan laporan bulanan.
- Sebagai warga, saya melihat ringkasan kas agar yakin iuran dipakai dengan benar.

**BR**
- BR02.1 Kas (`cash_accounts`): punya nama, jenis (`bank`/`tunai`), tingkat perumahan (tidak ada kas RT, D24), saldo awal + tanggal saldo awal. Saldo = saldo awal + Σ pemasukan − Σ pengeluaran (transaksi tidak void).
- BR02.2 Kategori pemasukan default: IPL, Iuran insidental, Sumbangan, Sewa aset/fasilitas, Lainnya. Kategori pengeluaran default: Gaji security, Kebersihan & sampah, Listrik & air fasum, Perbaikan & perawatan, Kegiatan warga, Administrasi, Sosial (duka/sakit), Lainnya. Bendahara bisa menambah kategori.
- BR02.3 Pembayaran IPL yang disetujui **otomatis** membuat transaksi pemasukan di kas tujuan (kas yang terhubung ke rekening tujuan transfer), kategori IPL, tertaut ke `payment_id`.
- BR02.4 Transaksi tidak bisa dihapus; hanya **void** dengan alasan (tercatat audit). Transaksi bulan yang sudah **ditutup** (`finance_periods.closed_at`) tidak bisa diubah/void; koreksi dicatat sebagai transaksi baru di bulan berjalan.
- BR02.5 Tutup buku bulanan: bendahara menekan "Tutup Buku [bulan]" → laporan terkunci, PDF laporan dibuat & disimpan di Dokumen (folder Laporan Keuangan), pengumuman otomatis (opsional) ke warga.
- BR02.6 Pengeluaran ≥ ambang (default Rp 2.000.000, bisa diatur) membutuhkan persetujuan ketua_rw sebelum tercatat final (status `pending_approval` → `approved`). **Sejak D52** aturan ini diatur hanya di **Matriks Persetujuan** (kolom ambang di Kas & Rekening sudah dicabut; nilainya tetap menjadi bawaan sampai matriks diatur) (Pengaturan → Matriks Persetujuan): Super Admin dapat mengatur rentang nominal dan penyetuju bertingkat (maks. dua) untuk pengeluaran kas, pembebasan tagihan, pembatalan kuitansi, penerbitan iuran insidental, dan peminjaman aset.
- BR02.7 Warga melihat **ringkasan**: saldo per kas, total pemasukan & pengeluaran per kategori per bulan, grafik 12 bulan, daftar pengeluaran (tanggal, kategori, deskripsi, nominal) **tanpa** nama pembayar IPL.

**Laporan bendahara (ekspor PDF & Excel):**
1. Laporan Arus Kas Bulanan (per kas, per kategori, saldo awal/akhir).
2. Buku Kas Harian (semua transaksi periode tertentu).
3. Rekap IPL per bulan (jumlah tagihan, lunas, tunggakan, persentase) per RT & blok.
4. Daftar Tunggakan per rumah (bulan tertunggak, total).
5. Rekap Iuran Insidental.

**AC**
- AC02.1 Given bendahara menyetujui pembayaran 3 bulan @Rp150.000, then satu transaksi pemasukan Rp450.000 tercatat di kas tujuan dengan tautan ke pembayaran.
- AC02.2 Given bulan November sudah ditutup, when bendahara mencoba void transaksi November, then ditolak dengan pesan jelas.
- AC02.3 Laporan arus kas PDF memuat kop perumahan, periode, tanda tangan digital (nama bendahara & ketua_rw + tanggal), dan angka saldo akhir sama dengan saldo di dasbor.

### F03 — Laporan Warga (Fase 3)

**US**: Sebagai warga, saya melaporkan masalah (lampu jalan mati, sampah, keamanan, tetangga berisik, dll.) dengan foto dan memantau statusnya.

**BR**
- BR03.1 Kategori: `kebersihan`, `keamanan`, `fasilitas_rusak`, `lampu_jalan`, `saluran_air`, `ketertiban`, `kebisingan`, `hewan`, `lainnya`.
- BR03.2 Maksimal 5 foto (dikompres di klien ke ≤ 1600px sisi terpanjang, JPEG/WebP, ≤ 1 MB per foto setelah kompres).
- BR03.3 Visibilitas: `private` (pelapor + pengurus) default; `public` (tampil di "Laporan Sekitar" tanpa nama pelapor) jika pelapor memilih. Kategori `ketertiban`/`kebisingan` selalu private.
- BR03.4 Status: `baru` → `diproses` → `selesai` / `ditolak` (wajib alasan). Pelapor dapat notifikasi setiap perubahan dan bisa memberi rating 1–5 setelah selesai.
- BR03.5 Pengurus bisa mengubah laporan menjadi **tiket maintenance** (F15) — status laporan mengikuti tiket.
- BR03.6 Laporan dirutekan ke Ketua RT dari rumah pelapor; kategori `keamanan` juga ke koordinator_security.

**AC**: Given warga mengirim laporan kategori lampu jalan dengan 2 foto, then Ketua RT terkait menerima notifikasi dan laporan muncul di antrean "Baru" dengan foto dapat dibuka.

### F04 — Data & Akses Peminjaman Aset (Fase 3)

**US**: Sebagai warga, saya meminjam tenda/kursi/sound/balai warga untuk acara; sebagai pengurus, saya menyetujui dan mencatat serah-terima.

**BR**
- BR04.1 Aset punya: nama, jenis (`barang`/`ruang`), jumlah total, kondisi, lokasi simpan, foto, boleh dipinjam warga (ya/tidak), perlu persetujuan (ya/tidak), maksimal hari pinjam, biaya sewa (Rp, 0 = gratis), deposit, penanggung jawab.
- BR04.2 Pengajuan: pilih aset, jumlah, tanggal-jam mulai & selesai, keperluan. Sistem menolak jika jumlah tersedia pada rentang itu < jumlah diminta (cek di RPC `request_asset_loan` dengan row lock).
- BR04.3 Status: `diajukan` → `disetujui`/`ditolak` → `dipinjam` (serah-terima, kondisi & foto) → `dikembalikan` (kondisi & foto). `dibatalkan` oleh peminjam sebelum `dipinjam`. Otomatis `terlambat` jika lewat `end_at` belum kembali (cron).
- BR04.4 Biaya sewa > 0 → tagihan dibuat sebagai `bills` tipe `asset_rental` untuk rumah peminjam setelah disetujui (dibayar seperti IPL).
- BR04.5 Kalender ketersediaan per aset terlihat semua warga (tanpa nama peminjam, cukup "Terpakai").

**AC**: Given 50 kursi dan 40 sedang disetujui untuk 17 Agt, when warga minta 20 kursi tanggal sama, then ditolak dengan info "Tersedia 10".

### F05 — CCTV (Fase 2; live stream Fase 5)

**BR**
- BR05.1 Daftar kamera: nama, lokasi, blok (opsional), visibilitas `public`/`internal`, serial perangkat & channel (internal), tautan aplikasi (`app_link`), tautan web (opsional), urutan, aktif.
- BR05.2 Menekan kamera → membuka Hik-Connect (deep link jika tersedia, jika tidak membuka aplikasi Hik-Connect di Play Store/App Store dengan petunjuk "Buka Hik-Connect → pilih perangkat *[nama]* → channel *[n]*").
- BR05.3 Panduan pertama kali: layar petunjuk cara pasang & login Hik-Connect (akun dibagikan pengurus di luar aplikasi — **aplikasi tidak menyimpan kredensial Hik-Connect**).
- BR05.4 Fase 5: kolom `stream_url` (HLS/WebRTC via server go2rtc/MediaMTX) → pemutar dalam aplikasi.

**AC**: Warga tidak pernah melihat kamera `internal` di daftar maupun via API.

> ⚠️ Builder: format deep link Hik-Connect tidak terdokumentasi resmi. Verifikasi di perangkat; jika tidak ada skema yang stabil, gunakan intent paket Android `com.connect.enduser` (verifikasi nama paket di Play Store) dan tautan toko aplikasi sebagai fallback.

### F06 — UMKM (Fase 3)

**BR**
- BR06.1 Warga (akun terverifikasi) mendaftarkan usaha: nama, kategori (`makanan_minuman`, `kue_camilan`, `jasa`, `fashion`, `kerajinan`, `kesehatan_kecantikan`, `elektronik_servis`, `les_pendidikan`, `lainnya`), deskripsi, logo/foto (≤ 5), nomor WhatsApp, Instagram (opsional), jam buka, layanan antar (ya/tidak).
- BR06.2 Produk/menu: nama, deskripsi (opsional, maks 500 karakter), harga (Rp, opsional "mulai dari"), foto, tersedia (ya/tidak). Maks 30 produk per usaha. Halaman usaha menampilkan produk satu baris per produk seperti katalog toko (foto, nama, deskripsi, harga, status); produk yang tersedia punya tombol "Pesan via WhatsApp" sendiri dengan teks yang menyebut produk itu (BR06.4). Tetap tanpa keranjang dan pembayaran di aplikasi (D26).
- BR06.3 Status: `draft` → `menunggu_moderasi` → `aktif`/`ditolak` (alasan) → `nonaktif` (oleh pemilik). Moderator: sekretaris/ketua_rw/super_admin.
- BR06.4 Tombol "Pesan via WhatsApp" → `https://wa.me/62xxx?text=` dengan teks templat "Halo, saya warga [Blok-No] dari aplikasi SatuPagar, mau tanya ...". Tidak ada transaksi di aplikasi.
- BR06.5 Direktori hanya terlihat warga perumahan (bukan publik internet).

### F07 — Panic Button (Fase 2)

**US**: Sebagai warga dalam keadaan darurat, saya menekan satu tombol dan security + Ketua RT langsung tahu lokasi saya, lalu seluruh warga dan pengurus perumahan ikut tahu.

**BR**
- BR07.1 Tombol panic selalu dapat dijangkau: tombol tengah di bottom navigation warga (mobile), dan tombol tetap di header (desktop).
- BR07.2 Aktivasi: **tekan & tahan 3 detik** (indikator lingkaran progres + getar). Alternatif aksesibel (tanpa gerakan tahan, WCAG 2.5.1/2.5.7): tekan sekali → dialog konfirmasi besar "Kirim sinyal darurat?" dengan tombol **Kirim** → setara.
- BR07.3 Setelah aktif: layar jenis kejadian — 🔥 Kebakaran, 🚨 Kejahatan/Pencurian, 🏥 Darurat Medis, ⚠️ Lainnya. Jika tidak memilih dalam 5 detik → dikirim sebagai `darurat_umum`. Jenis bisa diperbarui setelah terkirim.
- BR07.4 Penerima & waktu (D16, D17). Pengirim boleh warga, security, atau pengurus; akun tanpa rumah (staf) wajib memilih rumah/lokasi kejadian:
  - **T+0**: security yang sedang bertugas (shift aktif saat ini) + Ketua RT dari RT rumah tersebut. Jika tidak ada shift aktif → semua akun `security` + `koordinator_security`.
  - **T+10 detik** (jika tidak dibatalkan): **seluruh perumahan** (D44) — semua warga terverifikasi di semua blok dan semua staf (security, koordinator security, Ketua RT/RW, bendahara, sekretaris, super_admin), kecuali pengirim. Akun yang rumahnya masih menunggu verifikasi tidak ikut. Semua mendapat push berprioritas kritis.
  - **T+60 detik** tanpa ada yang menekan "Saya menuju lokasi": alarm ditandai tereskalasi dan warga pengirim melihat tombol "Telepon Pos Security" (nomor di pengaturan perumahan). Ke `security`, `koordinator_security`, `ketua_rw`, `super_admin` yang belum menerima alarm, eskalasi tetap mengirim; sejak D44 mereka sudah menerimanya di T+10, sehingga eskalasi umumnya tidak menambah penerima.
- BR07.5 Pembatalan: pengirim bisa membatalkan dalam 10 detik pertama tanpa alasan ("Tidak sengaja"). Setelah 10 detik, pembatalan butuh alasan dan semua penerima mendapat notifikasi "Dibatalkan oleh pengirim: [alasan]".
- BR07.6 Respons: penerima pertama dengan peran **security atau koordinator_security** yang menekan **"Saya menuju lokasi"** menjadi penanggung jawab (`acknowledged_by`, status `ditangani`); penerima lain melihat "Ditangani oleh Pak Joko". Pengurus/tetangga dapat menekan **"Saya juga membantu"** (tercatat di log, terlihat semua penerima) tetapi **tidak** menghentikan eskalasi — eskalasi hanya berhenti bila security/koordinator sudah merespons (D30). Status: `aktif` → `ditangani` → `selesai` (catatan wajib) / `alarm_palsu` / `dibatalkan`.
- BR07.7 Isi alarm: jenis, nama pengirim, rumah (Blok-No), RT, waktu, nomor HP pengirim (tap untuk telepon), lokasi GPS jika izin diberikan (opsional), posisi di denah blok.
- BR07.8 Anti-penyalahgunaan: maksimal 3 panic per akun per 1 jam (ke-4 ditolak dengan instruksi telepon pos). ≥ 2 `alarm_palsu` dalam 30 hari → notifikasi ke Ketua RT.
- BR07.9 Pengalaman alarm di APK: notifikasi kanal `panic` (importance HIGH/MAX, suara sirene khusus, getar panjang, tampil di layar kunci, full-screen intent untuk akun security). Di web/PWA: notifikasi web push + bunyi saat tab terbuka; **web tidak dijamin** — tampilkan banner di versi web "Pasang aplikasi Android agar alarm darurat selalu berbunyi".
- BR07.10 Riwayat panic terlihat pengurus & security; warga melihat riwayat miliknya.

**AC**
- AC07.1 Given shift Pak Joko aktif, when warga C-12 mengirim panic, then HP Pak Joko berbunyi alarm layar penuh dalam ≤ 5 detik (target p95, jaringan normal).
- AC07.2 Given dibatalkan pada detik ke-6, then tidak ada warga atau pengurus selain penerima awal yang menerima notifikasi apa pun.
- AC07.3 Given tidak ada respons 60 detik, then eskalasi terkirim tepat sekali (idempoten).
- AC07.4 Pembaca layar mengumumkan status ("Sinyal terkirim. Menunggu respons security.") via `aria-live="assertive"`.

### F08 — Pengumuman / Info Update (Fase 1)

**BR**
- BR08.1 Isi: judul (≤ 120 karakter), isi (rich text terbatas: tebal, miring, daftar, tautan; disimpan sebagai Markdown, dirender dengan sanitasi), kategori (`umum`, `keuangan`, `keamanan`, `kegiatan`, `kebersihan`, `darurat`, `lainnya`), lampiran (gambar/PDF ≤ 5 file, ≤ 10 MB total), sematkan (pin), jadwal tayang, tanggal kedaluwarsa.
- BR08.2 Audiens: semua warga, RT tertentu (multi-pilih), blok tertentu, peran tertentu (mis. hanya pengurus). Ketua RT hanya bisa memilih RT-nya.
- BR08.3 Status: `draft` → `terjadwal` → `tayang` → `arsip`. Push otomatis saat tayang sesuai audiens dan preferensi penerima; kategori `darurat` selalu push dengan prioritas tinggi.
- BR08.4 Tanda baca: sistem mencatat siapa yang membuka; penulis melihat "Dibaca 312 / 498 rumah".
- BR08.5 Pengumuman tersemat maksimal 3; yang lebih lama otomatis lepas sematan.

### F09 — Jadwal Security (Fase 2)

**BR**
- BR09.1 Templat shift (default): Pagi 06:00–14:00, Siang 14:00–22:00, Malam 22:00–06:00 (melewati tengah malam). Pos jaga: Pos Utama, Pos Belakang (dapat diatur).
- BR09.2 Koordinator membuat jadwal bulanan: grid tanggal × shift × pos, pilih petugas. Salin jadwal minggu/bulan lalu. Peringatan jika petugas dijadwalkan dua shift bertumpuk atau > 2 shift berturut-turut.
- BR09.3 Absensi: petugas tekan "Mulai Jaga" (foto selfie + lokasi GPS, toleransi 15 menit sebelum s/d 30 menit setelah jam mulai) dan "Selesai Jaga". Terlambat > 15 menit ditandai.
- BR09.4 Tukar shift: petugas A mengajukan ke petugas B → B menyetujui → koordinator menyetujui → jadwal berubah.
- BR09.5 "Petugas bertugas saat ini" diturunkan dari jadwal (dan absensi bila ada) — dipakai untuk routing panic & tampil di beranda warga ("Security bertugas: Pak Joko, Pos Utama").
- BR09.6 Rekap bulanan kehadiran per petugas (ekspor Excel) untuk dasar penggajian.

### F10 — Jadwal Rapat Pengurus (Fase 3)

**BR**
- BR10.1 Rapat = `events` dengan `kind = 'board_meeting'`: judul, agenda (daftar poin), waktu, lokasi atau tautan online, peserta (peran/orang), lampiran.
- BR10.2 Undangan → notifikasi; peserta RSVP (Hadir/Tidak/Mungkin). Pengingat H-1 dan 1 jam sebelum.
- BR10.3 Notulen: sekretaris menulis ringkasan, keputusan (daftar), tindak lanjut (penanggung jawab + tenggat), daftar hadir (centang). Notulen dipublikasikan → tersimpan ke Dokumen (folder Notulen).
- BR10.4 Tindak lanjut muncul di dasbor penanggung jawab sampai ditandai selesai.

### F11 — Dukungan APK & Web (Fase 0 web/PWA, Fase 2 APK)

**BR**
- BR11.1 Satu kode React. Web responsif (360px s/d 1920px), PWA (installable, offline shell, cache aset), APK Android via Capacitor (min Android 8 / API 26, target API terbaru yang disyaratkan Play Store).
- BR11.2 iOS: memakai web/PWA (tidak ada build iOS di fase 1–4). Catatan: notifikasi web push di iOS hanya berfungsi untuk PWA yang ditambahkan ke Home Screen (iOS 16.4+).
- BR11.3 Distribusi APK: Google Play (direkomendasikan, akun developer organisasi) **atau** unduhan langsung dari situs (sideload). Lihat `02-arsitektur.md` §8 tentang implikasi full-screen intent.
- BR11.4 Fitur khusus APK: alarm panic andal, kamera untuk scan QR tamu (web juga bisa via `getUserMedia`), notifikasi push native, biometrik untuk membuka aplikasi (opsional).
- BR11.5 Pembaruan: web otomatis; APK memeriksa versi minimal (`app_config.min_android_version_code`) dan meminta update jika terlalu lama.

### F12 — E-IPL & Payment Gateway (Fase 1; gateway Fase 5 opsional)

**US**
- Sebagai warga, saya melihat tagihan IPL, membayar beberapa bulan sekaligus dengan mengunggah satu bukti transfer, dan mendapat kuitansi digital.
- Sebagai bendahara, saya memverifikasi bukti dengan cepat dan mencatat pembayaran tunai.

**BR**
- BR12.1 Tarif IPL tersusun dari **komponen** (1–12, nama bebas, mis. Iuran Kas, Iuran Security, Iuran Sampah) yang diatur Bendahara; tiap komponen punya tarif sama rata untuk semua rumah dengan `effective_from` sendiri (`billing_components`, `billing_rates`). Mengubah tarif atau nama tidak mengubah tagihan yang sudah terbit. Lihat D45.
- BR12.2 **Generate tagihan otomatis** (nominal = jumlah komponen yang berlaku bagi rumah itu pada periode, setelah dikurangi pengecualian aktif; rumah tanpa komponen tersisa tidak ditagih) pada **tanggal terbit** yang diatur perumahan (1–28, bawaan tanggal 1; dapat dimatikan; D48; tanggal terbit yang lebih besar dari tanggal jatuh tempo menerbitkan tagihan **bulan berikutnya**, mis. dibuka tgl 26 dan jatuh tempo tgl 1, selain itu bulan berjalan) pukul 00:05 WIB (pg_cron) untuk setiap rumah dengan `units.is_billable = true`. Jatuh tempo default tanggal 10 (pengaturan). Setiap tagihan baru dikabarkan ke warga lewat **tiga jalur**: push, notifikasi di aplikasi, dan kartu tagihan di beranda warga ("Tagihan {Bulan Tahun} sudah dibuka untuk dibayar"). Idempoten (unique `unit_id, bill_type, period`). Rumah `kosong`/`belum_serah_terima` tetap ditagih kecuali `is_billable=false` diset bendahara (keputusan per rumah).
- BR12.3 Bendahara bisa membuat tagihan **di muka** (warga bayar 12 bulan sekaligus): sistem menerbitkan tagihan bulan-bulan mendatang untuk rumah tersebut saat warga memilihnya di layar bayar.
- BR12.4 Alur bayar transfer:
  1. Warga memilih tagihan (default: semua yang belum lunas, terlama dulu; boleh tambah bulan ke depan s/d 12).
  2. Layar menampilkan total, rekening tujuan (bank, nomor — tombol salin, atas nama; default = `estate_settings.default_payment_cash_account_id`; jika ada > 1 rekening `is_payment_destination`, warga memilih salah satu dan pilihannya disimpan di `payments.cash_account_id`) dan **kode unik** opsional (3 digit terakhir, pengaturan, default nonaktif). Nominal transfer **terkunci** sama dengan total tagihan yang dipilih (membayar lebih: tambahkan tagihan di muka); pemeriksaan AI memakai nominal itu dan rekening tujuan yang dipilih untuk menilai bukti.
  3. Warga mengunggah bukti (foto/PDF ≤ 5 MB), mengisi tanggal transfer & bank asal (opsional).
  4. Tagihan terpilih berstatus `menunggu_verifikasi`; pembayaran `pending`.
  5. Bendahara: antrean verifikasi (terlama dulu) → lihat bukti berdampingan dengan detail → **Setujui** atau **Tolak** (alasan wajib, pilihan cepat: "Nominal tidak sesuai", "Bukti tidak terbaca", "Transfer belum masuk", "Lainnya").
  6. Disetujui → tagihan `lunas`, kuitansi terbit (nomor `KIR2/IPL/2026/12/00123`), transaksi kas otomatis, notifikasi warga. Ditolak → tagihan kembali `belum_bayar`, warga dapat notifikasi berisi alasan.
- BR12.5 Nominal transfer ≠ total tagihan: bendahara bisa menyetujui sebagian (alokasi manual ke tagihan tertentu; satu tagihan hanya lunas bila teralokasi penuh) atau menolak. Kelebihan bayar — termasuk rupiah **kode unik** — dicatat sebagai **saldo deposit rumah** (`unit_credits`) yang otomatis dipakai untuk tagihan berikutnya. Pencatatan kas: lihat `06-alur-sistem.md` §2 *Pencatatan kas*.
- BR12.9 Cicilan IPL (D60): bila perumahan menyalakannya, warga memilih satu tagihan lalu *bayar lunas*, *cicilan fleksibel* (nominal bebas ≥ minimum, ≤ sisa), atau *cicilan beberapa kali* (2–12). Tagihan tampil "Dicicil" dengan progres dan sisa; lunas saat total yang disetujui = nominal. Bendahara memilih bulan dan nominal saat menyetujui atau mencatat tunai, dan memantau di halaman Cicilan IPL. Kriteria: nominal di bawah minimum atau di atas sisa ditolak; pembebasan dan pembatalan tagihan yang sudah dicicil ditolak; laporan tunggakan memakai sisa. Pembayaran sebagian di BR12.5 berlaku per tagihan lewat fitur ini.
- BR12.6 Pembayaran tunai: bendahara memilih rumah → tagihan → "Catat tunai" → langsung `lunas` + kuitansi.
- BR12.7 Kuitansi: PDF (dibuat di klien dari data kuitansi yang **immutable** di `receipts.snapshot`), memuat logo/kop, nomor, tanggal, rumah, nama pembayar, rincian periode, total, metode, nama bendahara verifikator, QR verifikasi (URL `/verifikasi/kuitansi/{public_code}` menampilkan keaslian: nomor, tanggal, total, status — tanpa data pribadi).
- BR12.8 Pengingat otomatis: H-3 jatuh tempo, hari jatuh tempo, dan setiap tanggal 20 untuk tunggakan (notifikasi in-app + push; WhatsApp Fase 5).
- BR12.9 Bendahara bisa **membebaskan** tagihan (alasan wajib, mis. warga kurang mampu/duka): status menjadi `menunggu persetujuan pembebasan` (tidak bisa dibayar/dipilih) → ketua_rw menyetujui (`dibebaskan`) atau menolak (kembali `belum bayar`).
- BR12.10 **Payment gateway (Fase 5, opsional)**: Midtrans atau Xendit (Snap/Invoice: VA, QRIS, e-wallet). Skema sudah menyiapkan `payments.method = 'gateway'`, `payment_gateway_events`. Webhook → Edge Function verifikasi signature → pembayaran `approved` otomatis tanpa bendahara. Biaya admin gateway ditanggung warga (ditampilkan sebelum bayar) — keputusan final di Fase 5.
- BR12.11 **Pengecualian komponen per rumah**: Bendahara/Super Admin (MFA) memilih rumah, satu atau beberapa komponen, bulan mulai (bulan berjalan atau setelahnya), bulan akhir opsional, dan alasan (≥ 5 karakter, tanpa data identitas). Pengecualian dapat dicabut (tidak dihapus) dan hanya memengaruhi tagihan yang diterbitkan sesudahnya; tagihan bulan berjalan yang sudah terbit diperbaiki dengan batalkan lalu terbitkan ulang. Contoh: rumah belum dihuni dikecualikan dari Iuran Sampah (Rp150.000 menjadi Rp115.000).
- BR12.12 **Laporan per komponen** (Bendahara, Super Admin, Ketua RW): per bulan dan komponen, jumlah ditagih, lunas, belum dibayar, dan dibebaskan; tagihan lama tanpa rincian ditampilkan sebagai "Tanpa rincian". Maksimal 24 bulan per tampilan.
- BR12.13 **Pengecekan bukti transfer oleh AI (antrean, D46)**: bila Super Admin menyalakan fitur dan mengisi kunci API, bukti transfer baru dibaca AI di belakang layar (bukan saat warga mengirim). Hasil menjadi lencana di antrean verifikasi: Valid (AI), Perlu dicek (dengan alasan), Gagal dicek, Tidak dicek (PDF), atau Belum dicek. Putusan: bukti transfer asli, tidak dimanipulasi, nominal sama persis dengan yang diajukan. AI tidak menyetujui pembayaran; Bendahara tetap menyetujui dan dapat menyetujui sekaligus yang bertanda Valid (AI). Bendahara dapat meminta cek ulang.

**AC**
- AC12.1 Given tarif Rp150.000 dan 500 rumah billable, when cron berjalan 1 Jan, then 500 tagihan Januari dibuat; menjalankan ulang tidak membuat duplikat.
- AC12.2 Given warga memilih Nov, Des, Jan dan unggah bukti, then ketiga tagihan `menunggu_verifikasi` dan tidak bisa dipilih lagi pada pembayaran lain.
- AC12.3 Given pembayaran ditolak, then tagihan bisa dibayar ulang dan riwayat penolakan tetap tersimpan.
- AC12.4 Kuitansi yang sudah terbit tidak berubah walau nama warga/tarif berubah kemudian.
- AC12.6 Given fitur pengecekan AI aktif dan warga mengirim bukti Rp150.000 yang terbaca Rp150.000, then pembayaran tetap `menunggu verifikasi` dan antrean Bendahara menampilkan "Valid (AI)"; bukti yang terbaca Rp140.000 menampilkan "Perlu dicek" beserta alasannya; bila AI mati atau gagal, pembayaran tetap bisa dicek manual.
- AC12.5 Given komponen Kas 20.000, Security 95.000, Sampah 35.000 dan satu rumah dikecualikan dari Sampah, when tagihan terbit, then rumah itu Rp115.000 (2 item) dan rumah lain Rp150.000 (3 item).

### F13 — Dasbor Kepatuhan Pembayaran (Fase 1)

**Isi dasbor (bendahara, ketua_rw, super_admin; ketua_rt hanya RT-nya):**
- Kartu KPI: % rumah lunas bulan berjalan, total terkumpul vs target, jumlah rumah menunggak ≥ 3 bulan, total tunggakan Rp, antrean verifikasi.
- Grafik tren 12 bulan: % kepatuhan per bulan (garis) + nominal terkumpul (batang).
- Peta panas **Blok × Bulan** (warna = % lunas) dengan **teks persentase di setiap sel** (tidak hanya warna).
- Tabel per RT & per blok: rumah, lunas, belum, menunggu verifikasi, %.
- Daftar rumah menunggak: rumah, nama penanggung, bulan tertunggak, total, terakhir bayar, tombol "Kirim pengingat" (in-app/push; massal).
- Filter: periode, RT, blok, status. Ekspor Excel/PDF.

**BR**: status rumah per bulan = `lunas` jika semua tagihan IPL bulan itu `lunas`/`dibebaskan`; `menunggu` jika ada yang `menunggu_verifikasi`; selain itu `belum`. Rumah `is_billable=false` dikecualikan dari penyebut.

### F14 — Visitor Management (Fase 2)

**BR**
- BR14.1 **Pra-daftar oleh warga**: nama tamu, jenis (`tamu`, `keluarga`, `kurir`, `ojol`, `tukang_pekerja`, `lainnya`), HP (opsional), plat kendaraan (opsional), tanggal/jam perkiraan, berlaku (default hari itu 00:00–23:59, maks 7 hari), sekali pakai / berulang (tukang selama renovasi).
- BR14.2 Sistem menerbitkan **QR** berisi URL `https://{domain}/g/{token}` (token pseudorandom 128-bit, base64url). Pembuat dapat membuka kembali QR, menyalin kode atau tautan di detail kartu aktif. Warga membagikan via WhatsApp (tombol share) — halaman publik menampilkan QR besar + nama tamu + tujuan "Blok C" (tanpa nomor rumah lengkap & tanpa nama penghuni) + masa berlaku.
- BR14.2a Warga dapat menyalin kode 6 angka dari kartu aktif dan membagikannya lewat WhatsApp. Petugas memasukkan kode ini di halaman scan bila QR sulit dipindai. Tautan publik tetap memakai token 128-bit.
- BR14.3 **Security scan QR** (kamera di APK/web) → RPC `visitor_check_in` → tampil: nama tamu, rumah tujuan, nama tuan rumah, catatan → tekan **Izinkan Masuk** (opsional foto tamu/KTP? **tidak** — hanya foto wajah/kendaraan opsional) → tuan rumah dapat notifikasi "Tamu Anda, Budi, sudah masuk (14:02)".
- BR14.4 **Tamu tanpa QR**: security isi form manual (nama, rumah tujuan via pencarian Blok-No, keperluan, plat, foto opsional) → status `menunggu_konfirmasi` → tuan rumah dapat notifikasi dengan tombol **Izinkan / Tolak** → security melihat jawaban real-time. Tanpa jawaban 3 menit → security memutuskan (dicatat "diputuskan security").
- BR14.5 Check-out: scan QR lagi atau tekan "Keluar" di daftar tamu aktif. Tamu aktif > 24 jam ditandai.
- BR14.6 Kurir/ojol cepat: tombol 1-ketuk "Kurir ke [rumah]" tanpa nama wajib.
- BR14.7 Riwayat tamu: warga lihat tamu rumahnya; security & pengurus lihat semua (retensi 12 bulan, lalu dihapus data pribadi tamu).
- BR14.8 Daftar larangan (blacklist) sederhana: nama/plat + alasan; check-in yang cocok memberi peringatan ke security (tidak memblokir otomatis).

### F15 — Maintenance & Facility (Fase 4)

**BR**
- BR15.1 Fasilitas: nama, jenis (`taman`, `jalan`, `lampu_jalan`, `saluran_air`, `pos_security`, `balai_warga`, `lapangan`, `gerbang`, `pompa_air`, `tempat_sampah`, `lainnya`), lokasi/blok, kondisi (`baik`, `perlu_perhatian`, `rusak`), foto, catatan.
- BR15.2 Tiket: dari laporan warga (F03), dibuat pengurus/security, atau otomatis dari jadwal rutin. Field: judul, deskripsi, fasilitas, prioritas (`rendah`, `sedang`, `tinggi`, `darurat`), penanggung jawab (pengurus) dan/atau vendor, jadwal, estimasi & biaya aktual, foto sebelum/sesudah.
- BR15.3 Status: `terbuka` → `dijadwalkan` → `dikerjakan` → `selesai` / `dibatalkan`. Selesai dengan biaya > 0 → opsi "Catat sebagai pengeluaran kas" (prefill transaksi, tertaut).
- BR15.4 Perawatan rutin: fasilitas + interval (mingguan/bulanan/3 bulanan/6 bulanan/tahunan) + vendor → cron membuat tiket 7 hari sebelum jatuh tempo.

### F16 — Manajemen Vendor (Fase 4)

**BR**
- BR16.1 Vendor: nama, kategori (`kebersihan`, `keamanan`, `listrik`, `pertamanan`, `perbaikan_bangunan`, `pengangkutan_sampah`, `air`, `lainnya`), kontak (nama, HP, email), alamat, rekening (bank + nomor — tampil tersamar kecuali bendahara), status (`aktif`, `nonaktif`, `diblokir`), catatan.
- BR16.2 Kontrak: judul, nilai (Rp), mulai, selesai, dokumen (PDF, disimpan di F18), status; pengingat 30 hari sebelum berakhir ke sekretaris & ketua_rw.
- BR16.3 Penilaian 1–5 + komentar setelah tiket maintenance selesai; rata-rata tampil di profil vendor.
- BR16.4 Riwayat: tiket yang dikerjakan, total pembayaran (dari transaksi kas tertaut `vendor_id`).

### F17 — Voting & Musyawarah (Fase 3)

**BR**
- BR17.1 Voting: judul, deskripsi (Markdown), tipe (`pilihan_tunggal`, `pilihan_ganda` dengan maks pilihan, `setuju_tidak`), opsi (2–10), audiens (semua rumah / RT tertentu), kuorum (% rumah eligible, default 50%), waktu buka & tutup, tampilan hasil (`setelah_ditutup` default / `langsung`), tautan ke rapat musyawarah (opsional).
- BR17.2 **Satu suara per rumah** (D09, D19): yang boleh memilih = kepala KK dari KK aktif terverifikasi di rumah itu, atau anggota dewasa (≥ 17 th) yang didelegasikan kepala KK (`households.voting_delegate_resident_id`). Pengaturan perumahan `voting_right` = `occupant` (default) / `owner`.
- BR17.3 **Rahasia**: tabel `poll_voters` (siapa sudah memilih) terpisah dari `poll_ballots` (isi pilihan) tanpa kolom penghubung, tanpa timestamp presisi, PK UUID v4 acak. Hasil hanya diambil lewat fungsi agregat. Lihat `05-security.md` §7 untuk batas jaminan.
- BR17.4 Suara tidak dapat diubah setelah dikirim (layar konfirmasi "Pilihan Anda tidak bisa diubah").
- BR17.5 Hasil: jumlah & persentase per opsi, partisipasi (rumah memilih / eligible), status kuorum (tercapai/tidak). Hasil dipublikasikan otomatis saat tutup → notifikasi.
- BR17.6 Musyawarah: setiap voting punya ruang diskusi (komentar berurutan, bisa dibalas 1 tingkat, laporkan komentar tidak pantas → moderator sembunyikan). Komentar menampilkan nama & blok (tidak anonim).
- BR17.7 Voting tidak bisa diedit setelah dibuka (hanya diperpanjang waktu tutup atau dibatalkan dengan alasan).

### F18 — Document Management (Fase 4)

**BR**
- BR18.1 Struktur folder (default): AD/ART & Peraturan, SK Pengurus, Notulen Rapat, Laporan Keuangan, Kontrak Vendor, Surat Masuk/Keluar, Formulir, Lainnya.
- BR18.2 Dokumen: judul, deskripsi, file (PDF, DOCX, XLSX, JPG/PNG; ≤ 20 MB), tag, tingkat akses: `publik_warga` (semua warga), `pengurus` (semua peran pengurus), `terbatas` (daftar peran tertentu).
- BR18.3 Versi: unggah versi baru → versi lama tetap tersimpan & bisa diunduh.
- BR18.4 Pencarian judul/tag/deskripsi (full-text `simple` + `unaccent`), filter folder & tahun.
- BR18.5 Pratinjau PDF/gambar dalam aplikasi; unduh via signed URL 5 menit.
- BR18.6 Dokumen otomatis masuk dari: tutup buku (F02), notulen (F10), kontrak (F16).

### F19 — Jumlah KK & Statistik Kependudukan (Fase 1)

**Isi (pengurus; Ketua RT untuk RT-nya; warga melihat angka agregat perumahan saja):**
- Total rumah, rumah dihuni, dikontrakkan, kosong.
- Total KK, total jiwa; per RT & per blok.
- Komposisi hubungan: kepala keluarga, suami/istri (pasangan), anak, orang tua/mertua, keluarga ikut tinggal (saudara, famili lain, cucu, menantu), ART, lainnya.
- Status tinggal: tetap, kontrak, ikut tinggal, sementara.
- Kelompok umur: balita (0–4), anak (5–12), remaja (13–17), dewasa (18–59), lansia (60+); jenis kelamin.
- Data verifikasi: KK terverifikasi vs pending; rumah tanpa data.
- Ekspor Excel (agregat & daftar tanpa NIK).

**BR**: hanya `residents.is_active = true` di `households.status = 'verified'` yang dihitung. Statistik dihitung lewat view/RPC agregat — tidak membuka data individu ke warga.

### F20 — Jadwal Kegiatan Warga (Fase 3)

**BR**
- BR20.1 Kegiatan = `events` dengan `kind = 'community_activity'`, kategori (`olahraga`, `pertemuan`, `keagamaan`, `sosial`, `kerja_bakti`, `perayaan`, `edukasi`, `lainnya`), judul, deskripsi, lokasi, waktu, poster (gambar), audiens (semua/RT), kuota (opsional), RSVP aktif/tidak.
- BR20.2 Kegiatan berulang (mis. senam setiap Minggu 06:00): disimpan sebagai seri (`event_series` dengan aturan mingguan/bulanan sederhana) → cron membuat instance 90 hari ke depan.
- BR20.3 Tampilan: kalender bulanan, daftar "Akan datang", detail; tambahkan ke kalender HP (unduh `.ics`).
- BR20.4 Kegiatan baru memberi notifikasi aplikasi dan push kepada warga terverifikasi sesuai audiens dan preferensi push. Seri baru memberi satu pemberitahuan dengan tautan ke jadwal pertama yang tersedia. Pengingat H-1 tetap dikirim ke peserta RSVP "Hadir".
- BR20.5 Peminjaman aset bisa ditautkan ke kegiatan (mis. tenda untuk 17-an).

---

## 4. Kebutuhan Non-Fungsional (NFR)

| Kode | Kategori | Kebutuhan |
|---|---|---|
| NFR-01 | Performa | LCP ≤ 2,5 s pada Android menengah 4G (Moto G Power / setara, throttling "Fast 4G"); INP ≤ 200 ms; bundle JS awal ≤ 200 KB gzip (route-based code splitting) |
| NFR-02 | Performa DB | Query daftar ≤ 100 ms p95 pada data 5 tahun (±30.000 tagihan, ±100.000 log tamu); semua query daftar berpaginasi (default 20, maks 100) |
| NFR-03 | Panic latency | Alarm sampai ke perangkat security ≤ 5 s p95 setelah tombol ditekan (jaringan normal) |
| NFR-04 | Ketersediaan | 99,5% bulanan (bergantung Supabase Pro + Cloudflare); halaman status sederhana |
| NFR-05 | Aksesibilitas | WCAG 2.2 level AA (lihat `03-design-system.md` §9) |
| NFR-06 | Keamanan | `05-security.md` — RLS semua tabel, MFA pengurus, enkripsi NIK, audit log |
| NFR-07 | Privasi | Patuh UU No. 27/2022 (PDP): persetujuan, minimisasi, hak subjek data, notifikasi kebocoran 3×24 jam |
| NFR-08 | Kompatibilitas | Chrome/Edge/Firefox/Safari 2 versi terakhir; Android 8+ (APK); iOS 16.4+ (PWA) |
| NFR-09 | Offline | Shell aplikasi & data terakhir yang dibaca (tagihan, pengumuman, kartu tamu QR) tersedia offline (read-only); aksi tulis membutuhkan koneksi dengan pesan jelas. Panic offline → tampilkan nomor telepon pos & tombol telepon |
| NFR-10 | Skala | 1 perumahan: 500 rumah, 2.500 akun, 50 akun pengurus/security; desain mendukung 20 perumahan tanpa perubahan skema |
| NFR-11 | Backup | Supabase PITR (Pro add-on) atau backup harian + ekspor mingguan ke storage terpisah; uji restore tiap 3 bulan |
| NFR-12 | Observabilitas | Sentry (frontend + edge functions), log Edge Functions, alert jika fungsi panic gagal |
| NFR-13 | Lokalisasi | Bahasa Indonesia; format `Rp 150.000`, tanggal `10 Des 2026`, jam 24h `14.05` (sesuai `Intl` locale `id-ID`) |

---

## 5. Di Luar Lingkup (Out of Scope) v1
- Aplikasi iOS native (pakai PWA).
- Chat langsung antar-warga / grup.
- Integrasi Dukcapil, e-KTP reader, unggah KTP/KK.
- Akuntansi berpasangan, pajak.
- Integrasi gerbang otomatis (boom gate/ANPR) — bisa dipertimbangkan setelah Fase 5.
- Multi-bahasa selain Indonesia (struktur i18n siap).
- Console super-admin multi-perumahan (Fase 5 jika diperlukan).
