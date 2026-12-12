# Changelog Dokumen

Catat setiap perubahan keputusan/spesifikasi di sini (terbaru di atas). Format: tanggal · dokumen · ringkasan · alasan · oleh.

## 2026-12-12 — SatuPagar (rebrand & UI)
- `2026-12-12 · 03-design-system.md · Tambah bagian 11 Pola Halaman Dasbor (StatCard, FilterBar, DataPanel, tabel .sp-table dan mode kartu di HP) dan uji sapuan responsif · Permintaan pengurus · Builder.`
- `2026-12-12 · README.md, 03-design-system.md · Navigasi hanya sidebar kiri induk→submenu untuk semua peran (D39); BottomNav/top nav dihapus; tombol Darurat di top bar warga; susunan menu admin/warga/security · Permintaan pengurus · Builder.`
- `2026-12-12 · README.md, 02-arsitektur.md, 03-design-system.md, ../AGENTS.md · Ganti nama produk menjadi SatuPagar, pakai HeroUI v3 untuk lapisan UI, ikon CSS tanpa emoji, logo baru dan aset turunannya, token radius/bayangan baru, bagian 10 Identitas Merek · Permintaan pengurus (D35–D38) · Builder.`

## 2026-12-12 — Fase 3
- `2026-12-12 · 04-database-schema.md, 05-security.md, 07-api-backend.md · Catat delegasi hak suara hanya oleh kepala KK dari KK terverifikasi (anggota aktif ≥ 17 th, tanggal lahir wajib), pembatasan ubah pengaturan perumahan, serta tidak ada RPC admin voting baru · Jaga hak suara rumah dan konsistensi dengan poll_representatives · Builder [T3.10].`
- `2026-12-12 · 04-database-schema.md, 05-security.md, 07-api-backend.md · Tambahkan lampiran rapat (tabel dan bucket), RPC daftar undangan/peserta/notulen/tindak lanjut, dan versi sumber PDF notulen pada publish_minutes · Jaga privasi undangan serta kesesuaian dokumen terbit dengan notulen · Builder [T3.07].`
- `2026-12-12 · 04-database-schema.md, 05-security.md, 07-api-backend.md · Jelaskan batas gabungan logo dan foto UMKM, akses foto menurut status usaha, serta RPC yang mengatur status usaha · Selaraskan skema dan akses direktori dengan BR06.1–BR06.5 · Builder [T3.05].`
- `2026-12-12 · 07-api-backend.md, 08-roadmap-tasks.md · Catat kuantitas tersedia, akses terbatas PIC, foto privat, dan penanganan tagihan saat pinjaman dibatalkan. Kaitkan peminjaman dengan jadwal kegiatan · Menjaga privasi peminjam dan status pembayaran · Builder [T3.04].`
- `2026-12-12 · 04-database-schema.md, 07-api-backend.md · Catat mode hak suara saat voting dibuka, alasan tutup lebih awal, dan perubahan jadwal · Jaga konsistensi snapshot rumah meski pengaturan perumahan berubah · Builder [T3.08].`
- `2026-12-12 · 01-prd.md, 04-database-schema.md · Selaraskan nilai enum kegiatan dan rapat dengan skema. Seri menyimpan poster dan kuota untuk diterapkan pada setiap jadwal · Ikuti skema resmi serta BR20.1–2 · Builder [T3.06].`
- `2026-12-12 · 08-roadmap-tasks.md · Catat bahwa pengurus menonaktifkan aset dari katalog · Matriks akses 05-security tidak memberi izin hapus aset · Builder [T3.03].`
- `2026-12-12 · 07-api-backend.md · Catat RPC pembuatan dan pembacaan laporan serta komentar · Jaga identitas pelapor publik dan validasi kepemilikan foto · Builder [T3.01].`

## 2026-12-11 — Fase 2
- `2026-12-11 · 04-database-schema.md, 07-api-backend.md, runbooks/setup-lingkungan.md · Catat anonimisasi riwayat dan kartu serta penghapusan foto tamu lewat Storage API · Penuhi retensi 12 bulan dan pertahankan antrean jika layanan sementara gagal · Builder [T2.14].`
- `2026-12-11 · 07-api-backend.md · Catat konfirmasi tamu tanpa QR di aplikasi web · Tuan rumah bisa menanggapi lewat aplikasi tanpa menunggu push perangkat · Builder [T2.13].`
- `2026-12-11 · 02-arsitektur.md, 07-api-backend.md · Catat RPC detail, riwayat, dan distribusi darurat dalam aplikasi · Memungkinkan pengujian web selama pengujian APK dan FCM tertunda · Builder [T2.07].`
- `2026-12-11 · 06-alur-sistem.md, 07-api-backend.md · Pisahkan pratinjau hasil scan dan konfirmasi masuk · Pastikan log baru dibuat setelah petugas memilih Izinkan Masuk sesuai BR14.3 · Builder [T2.12].`
- `2026-12-11 · 07-api-backend.md · Catat parameter tukar shift dan RPC rekap absensi · Menyelaraskan kontrak dengan implementasi F09 · Builder [T2.05].`
- `2026-12-11 · 07-api-backend.md · Catat penyimpanan respons ulang kartu tamu secara terenkripsi dan URL publiknya · Memungkinkan pengulangan permintaan tanpa menyimpan token sebagai teks biasa · Builder [T2.11].`
- `2026-12-11 · 02-arsitektur.md, spikes/T2.01-panic-alarm.md · Catat aturan izin layar penuh, perilaku FCM, opsi distribusi uji, dan matriks Android · Sesuaikan rancangan alarm dengan aturan Android yang berlaku dan pisahkan kajian dari hasil uji perangkat · Builder [T2.01].`

## 2026-12-11 — Fase 1
- `2026-12-11 · 03-design-system.md, 04-database-schema.md · Jadikan Terang sebagai tema awal pengunjung dan profil baru · Permintaan pengguna · Builder [T0.15].`
- `2026-12-11 · runbooks/setup-lingkungan.md · Catat opsi runner dengan IP tepercaya dan langkah pengaturan Auth serta SMTP produksi sesudah migrasi · Menyelaraskan rilis T1.31 dengan pembatasan jaringan dan konfigurasi Auth di dokumen arsitektur · Builder [T1.31].`
- `2026-12-11 · runbooks/setup-lingkungan.md, runbooks/restore-backup.md · Tambahkan seed Fase 1 serta workflow, konfigurasi, dan prosedur pemulihan salinan mingguan terenkripsi · Menyiapkan data awal dan pencadangan produksi T1.31 · Builder [T1.31].`
- `2026-12-11 · legal/kebijakan-privasi.md, legal/syarat-penggunaan.md · Siapkan draf dari template. Kolom dalam kurung siku tetap terbuka. Pratinjau draf tersedia untuk pengurus dengan MFA di lokal dan staging · Publikasi menunggu hasil peninjauan pengurus · Builder [T1.30].`
- `2026-12-11 · runbooks/restore-backup.md · Tambahkan latihan pemulihan lokal dan gunakan target remote eksplisit untuk pemeriksaan migrasi Supabase CLI · Menyimpan bukti latihan T1.31 dan memperjelas target pemeriksaan produksi · Builder [T1.31].`

## 2026-12-10 — Fase 1
- `2026-12-10 · 07-api-backend.md · Rekap kepatuhan memakai filter blok. Daftar tunggakan menerima filter blok, status, periode, dan cursor label rumah · Memenuhi F13 dan mendukung paginasi serta ekspor · Builder [T1.24].`
- `2026-12-10 · 07-api-backend.md · Catat RPC kontak perumahan, validasi cakupan peran, serta penolakan undangan untuk email terdaftar · Perubahan perumahan atomik dan akun yang ada dikelola melalui pemberian peran · Builder [T1.29].`
- `2026-12-10 · 04-database-schema.md, runbooks/setup-lingkungan.md · Impor rumah produksi memakai sesi super_admin MFA dan workflow rilis dijalankan secara manual dengan tag · Sesuai batas service_role di 05-security dan persetujuan manual di 02-arsitektur · Builder [T1.31].`

## 2026-12-10 — v1.1 (T1.04 JSONB reveal audit fix)
- `2026-12-10 · 05-security.md, 07-api-backend.md · Mengubah return type RPC reveal_resident_identity & reveal_household_kk_number dari text menjadi jsonb ({ok, value?, error?}) · Agar insert audit log gagal (sensitive_access_logs.success = false) tetap tersimpan (commit) dan tidak ikut ter-rollback saat exception dilempar Postgres · Builder [T1.04].`

## 2026-12-10 — v1 (draft disetujui pengurus)
- Set dokumen awal: README, 01–08, rencana Fase 0, runbooks, template legal, AGENTS.md.
- Hasil review teknis (builder check) diterapkan:
  - Ciphertext NIK/KK dipindah ke `private.resident_identities` / `private.household_identities` (revoke kolom tidak efektif) — D34.
  - View yang membuka data ke warga diganti RPC `security definer` (`list_cameras`, `get_display_names`, `get_on_duty_security`) — D34.
  - Klaim JWT dipecah menjadi `occupied_unit_ids` / `owned_unit_ids` + `household_move_in`; aturan akses penghuni vs pemilik — D29.
  - Hanya security/koordinator yang menghentikan eskalasi panic; `join_panic_response` untuk pengurus/tetangga — D30.
  - Hapus akun = soft delete — D31.
  - Pencatatan kas untuk deposit & reklasifikasi; status `waiver_pending`; `void_receipt` di state diagram — D32.
  - Undangan staf non-warga (`invite-staff`) — D33.
  - Perbaikan kecil: `polls.auto_open`, kategori `transfer_in/out` & `unit_deposit_in/out`, `submit_payment(p_payment_id)`, `trigger_panic(p_unit_id)`, `update_finance_settings`, rekening vendor ke `vendor_bank_accounts`.
- Keputusan pengurus: keuangan **terpusat**, tanpa kas RT — D24 (diubah dari usulan awal Claude).
- Rotasi kunci identitas: `app_config.identity_key_version` + flag `identity_maintenance` + `private.reencrypt_identities` (dari `runbooks/rotasi-kunci.md`).
