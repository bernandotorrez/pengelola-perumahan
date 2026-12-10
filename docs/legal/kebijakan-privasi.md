# Template Kebijakan Privasi — Warga KIR

> **Catatan untuk pengurus:** ini *template* yang disusun mengikuti UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi, bukan nasihat hukum. Isi bagian dalam `[kurung siku]`, lalu minta orang yang memahami hukum (mis. warga berlatar hukum) meninjaunya sebelum dipakai. Setiap perubahan material: naikkan versi (`estate_settings.privacy_policy_version`) agar warga diminta menyetujui ulang.
>
> **Catatan untuk builder:** teks ini ditampilkan di `/akun/privasi` dan ditautkan dari layar persetujuan saat daftar (`docs/01-prd.md` BR00.5). Ringkasan persetujuan saat daftar ada di bagian akhir.

---

**Kebijakan Privasi Aplikasi Warga KIR — [Nama Perumahan]**
Versi: [2026-12-v1] · Berlaku sejak: [tanggal]

## 1. Siapa kami
Aplikasi Warga KIR dikelola oleh **Pengurus [Nama Paguyuban/RW], [alamat]** ("Pengurus") sebagai pengendali data pribadi. Kontak privasi: **[nama], [nomor WhatsApp], [email]**.

## 2. Data yang kami kumpulkan
| Kelompok | Data | Wajib? |
|---|---|---|
| Akun | nama, email, nomor HP, password (tersimpan dalam bentuk hash, tidak bisa kami baca) | nama & email wajib |
| Keluarga | nama anggota keluarga, hubungan dalam keluarga, jenis kelamin, tanggal lahir, status tinggal, tanggal masuk/keluar | wajib untuk kepala keluarga |
| Identitas | NIK dan nomor KK | **tidak wajib** |
| Tambahan | agama, pekerjaan, foto profil | tidak wajib |
| Keuangan | tagihan IPL, pembayaran, foto bukti transfer, kuitansi | bila membayar lewat aplikasi |
| Keamanan | data tamu yang Anda daftarkan (nama, nomor HP, plat kendaraan), catatan sinyal darurat beserta lokasi GPS bila Anda izinkan | bila memakai fitur |
| Partisipasi | laporan warga & foto, komentar, data usaha UMKM, konfirmasi kehadiran, partisipasi voting | bila memakai fitur |
| Teknis | token notifikasi perangkat, versi aplikasi, catatan error tanpa data pribadi | otomatis |

Kami **tidak** meminta foto KTP atau foto Kartu Keluarga.

## 3. Untuk apa data dipakai
- Administrasi warga dan statistik kependudukan perumahan (dalam bentuk jumlah, bukan data individu).
- Penagihan dan pencatatan IPL serta iuran lain, penerbitan kuitansi, laporan keuangan.
- Keamanan lingkungan: sinyal darurat, pencatatan tamu, jadwal petugas.
- Komunikasi: pengumuman, pengingat, notifikasi.
- Pembuatan surat pengantar ke kelurahan (memakai NIK/No. KK hanya bila diperlukan).
- Musyawarah dan voting warga.

Dasar pemrosesan: persetujuan Anda dan pemenuhan kewajiban pengelolaan lingkungan perumahan.

## 4. Siapa yang bisa melihat data Anda
| Data | Yang bisa melihat |
|---|---|
| Data keluarga | anggota keluarga Anda, Ketua RT Anda, Ketua RW, Sekretaris, Admin Sistem |
| **NIK & No. KK** | **hanya Ketua RT Anda**, setelah verifikasi dua langkah, dengan mencatat alasan; setiap pembukaan tercatat. Pihak lain hanya melihat versi tersamar (mis. `3275••••••••0012`) |
| Tagihan & pembayaran | penghuni rumah Anda sejak tanggal masuk, pemilik rumah, Bendahara, Ketua RW, Admin Sistem, Ketua RT Anda |
| Tamu | penghuni rumah tujuan, petugas security, pengurus terkait |
| Sinyal darurat | petugas security, Ketua RT, tetangga satu blok (nama & nomor rumah Anda), pengurus |
| Pilihan voting | **tidak seorang pun** di aplikasi; pengurus hanya tahu rumah mana yang sudah memilih |

Kami tidak menjual atau membagikan data Anda kepada pihak lain untuk kepentingan komersial.

## 5. Penyedia layanan & lokasi data
Data disimpan di layanan **Supabase** (server di **Singapura**). Kami juga memakai Google Firebase (pengiriman notifikasi), Cloudflare (hosting aplikasi web), Sentry (catatan error, tanpa data pribadi), dan [penyedia email]. Penyedia tersebut memproses data atas instruksi kami.

## 6. Keamanan
Koneksi terenkripsi (HTTPS); NIK & No. KK disimpan terenkripsi; akses dibatasi sesuai peran; pengurus wajib memakai verifikasi dua langkah; aktivitas sensitif dicatat.

## 7. Berapa lama data disimpan
| Data | Lama |
|---|---|
| Data tamu | 12 bulan |
| Foto absensi petugas | 6 bulan |
| Data pribadi warga yang sudah pindah | 12 bulan setelah pindah, lalu dianonimkan (nama pada kuitansi tetap disimpan untuk keperluan audit keuangan) |
| Bukti transfer & catatan keuangan | 5 tahun |
| Catatan sinyal darurat | 3 tahun |
| Notifikasi | 6 bulan |

## 8. Hak Anda
Anda berhak: mendapat informasi tentang pemrosesan data; mengakses dan mendapat salinan data (menu **Akun → Privasi → Unduh data saya**); memperbaiki data (langsung di aplikasi atau melalui Ketua RT); menarik persetujuan dan menghapus akun (**Akun → Privasi → Hapus akun**); serta mengajukan keberatan. Hubungi kontak privasi pada bagian 1. Kami menanggapi paling lambat [3 × 24 jam / sesuai ketentuan yang berlaku].

## 9. Anak
Data anak diisi oleh kepala keluarga sebagai orang tua/wali, dengan persetujuan kepala keluarga.

## 10. Jika terjadi insiden
Bila terjadi kegagalan pelindungan data yang mengenai Anda, kami akan memberi tahu Anda secara tertulis paling lambat **3 × 24 jam** sejak kami mengetahuinya.

## 11. Perubahan kebijakan
Perubahan penting akan diumumkan di aplikasi, dan Anda akan diminta menyetujui versi baru.

---

## Ringkasan pada layar persetujuan saat daftar
> Dengan mendaftar, saya menyetujui Pengurus [Nama Perumahan] memproses data saya dan keluarga saya untuk administrasi warga, iuran, keamanan, dan komunikasi perumahan. NIK dan No. KK tidak wajib, disimpan terenkripsi, dan hanya dapat dibuka oleh Ketua RT saya. [Baca Kebijakan Privasi lengkap]
>
> ☐ Saya setuju (wajib)
