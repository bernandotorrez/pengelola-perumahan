# Changelog Dokumen

Catat setiap perubahan keputusan/spesifikasi di sini (terbaru di atas). Format: tanggal · dokumen · ringkasan · alasan · oleh.

## 2026-12-13 — Fase 4 (T4.01–T4.04)
- `2026-12-13 · 04-database-schema.md, 05-security.md, 07-api-backend.md · Fasilitas, vendor, tiket maintenance, jadwal rutin, kontrak, penilaian. Tiket/rekening vendor ditulis hanya lewat RPC (lebih ketat dari matriks lama yang mengizinkan INSERT langsung); rekening lengkap terbaca bendahara, ketua_rw, super_admin dengan aal2 (05 §4 mengalahkan BR16.1 yang hanya menyebut bendahara); sekretaris hanya bisa menulis rekening. Cron `maintenance_schedule_tickets` memajukan jadwal juga saat tiket dibatalkan; `vendor_contract_reminders` mengirim pengingat sekali per kontrak · Menjaga kontrak data, mencegah pembuatan tiket berulang setiap hari, dan batas hak akses rekening · Builder [T4.01–T4.04].`
- `2026-12-13 · 02-arsitektur.md, 07-api-backend.md · Foto tiket dan fasilitas disimpan di bucket `media`, bukan `report-photos`, karena kebijakan baca `report-photos` terikat ke tabel `reports` · Menghindari perubahan kebijakan laporan · Builder [T4.02].`
- `2026-12-13 · 05-security.md · Perbaikan: `private.can_manage_report`/`can_review_report` menjadi security definer (migration 010600). Sebelumnya staf yang membaca `report_events`/`reports` langsung gagal 42501 karena `authenticated` tidak punya USAGE pada schema `private` · Ditemukan saat menautkan laporan ke tiket · Builder [T4.02].`

## 2026-12-13 — Fase 4 (T4.07, T4.10) dan T2.03 web
- `2026-12-13 · 04-database-schema.md, 05-security.md, 07-api-backend.md · Dokumen lengkap: kolom `file_name`/`note`, vektor pencarian `simple` + `unaccent` lewat trigger (bukan kolom generated, karena `unaccent` tidak immutable), indeks nama folder akar, folder bawaan disamakan dengan BR18.1 (nama folder `bylaws`, `decrees`, `letters`, `forms` diganti), RPC `create_document`/`update_document`/`add_document_version`/`archive_document`/`search_documents`/`list_document_years`. RPC pengelola hanya bekerja pada dokumen yang terlihat oleh pemanggil, sehingga dokumen `restricted` tidak bisa diubah peran di luar daftarnya · Memenuhi BR18.2–18.5 dan AC T4.05; versi 1 dibuat otomatis agar berkas lama selalu bisa diunduh · Builder [T4.05].`
- `2026-12-13 · 05-security.md, 07-api-backend.md · Audit UI: RPC `list_audit_logs` (keyset, hanya nama kolom berubah), `get_audit_filter_options`, `list_security_alerts` (super_admin), cron `security_alerts` yang mengirim notifikasi `security.alert`. Halaman `/admin/audit` terbuka bagi super_admin dan ketua_rw (sesuai `05` §4/§10, yang menang atas permintaan "super_admin saja"); panel peringatan hanya super_admin. Aturan baru: reveal gagal ≥ 3/hari dan pembatalan panic ≥ 3/hari. Belum ada: login perangkat baru dan ekspor massal (tidak ada sumber datanya) · Memenuhi T4.06 sejauh data tersedia · Builder [T4.06].`
- `2026-12-13 · 05-security.md · Bucket `documents`: pengunggah (sekretaris, super_admin, bendahara, aal2) boleh membaca dan menghapus berkas miliknya yang belum dipakai dokumen/versi mana pun (pembersihan unggahan gagal); berkas yang dipakai dilindungi lewat fungsi definer sehingga tetap aman walau dokumennya tersembunyi oleh RLS · Mencegah berkas yatim tanpa membuka akses · Builder [T4.05].`
- `2026-12-13 · public/_headers · CSP menambah `frame-src blob:` dan `object-src 'none'` agar pratinjau PDF (blob dari signed URL) tampil di aplikasi · Builder [T4.05].`
- `2026-12-13 · 05-security.md, 07-api-backend.md · Unduh data saya mengembalikan JSON langsung dari `export-my-data` (tanpa signed URL dan tanpa PDF dulu); hapus akun meminta sandi di body dan memeriksa ulang di server, lalu MFA aal2 bila pengguna punya faktor MFA, dan memblokir super_admin terakhir · Data ekspor tidak disimpan di Storage sehingga tidak ada salinan yang tertinggal · Builder [T4.07].`
- `2026-12-13 · 05-security.md · Catat bahwa snapshot `audit_logs` (usia 5 tahun, tidak dapat diubah) tetap memuat nilai lama baris yang dianonimkan; hanya baris data hidup yang dianonimkan · Konsisten dengan tabel retensi dan sifat append-only log audit · Builder [T4.07].`
- `2026-12-13 · 04-database-schema.md, 07-api-backend.md · Tambah RPC `export_my_data`, `anonymize_user_account` (service_role), `register_device_token`/`unregister_device_token`, job `data_retention` (anonimisasi warga pindah 12 bulan, koordinat panic 3 tahun) dan `cleanup_notifications` (notifikasi 6 bulan, kunci idempotensi 24 jam), keduanya tercatat di `job_runs`. Retensi foto absensi 6 bulan belum ada · Memenuhi T4.07 dan jalur registrasi token T2.03 · Builder [T4.07][T2.03].`
- `2026-12-13 · 07-api-backend.md, runbooks/uji-beban.md · Dasbor kepatuhan membatasi tren/peta panas pada jendelanya (p50 45 → 15 ms pada data 5 tahun) · Hasil uji beban T4.10 · Builder [T4.10].`
- `2026-12-13 · runbooks/setup-lingkungan.md · Bagian D 👤: langkah Firebase, VAPID, secret FCM, dan variabel `VITE_FIREBASE_*`; web push mati otomatis tanpa variabel itu · Builder [T2.03].`

## 2026-12-12 — SatuPagar (rebrand & UI)
- `2026-12-13 · runbooks/setup-lingkungan.md, 07-api-backend.md · send-push kini mengirim lewat FCM HTTP v1 (service account), menonaktifkan token mati, dan dipanggil cron push_dispatch tiap menit; send-push tidak lagi memverifikasi JWT karena memakai header x-internal-secret · Menutup T2.03 sisi server tanpa SDK tambahan · Builder [T2.03].`
- `2026-12-12 · README.md, 03-design-system.md · Menu sidebar difilter menurut peran (ADMIN_ACCESS) dan guard rute admin mengikuti tabel yang sama; menu warga menyembunyikan halaman rumah tangga untuk akun tanpa rumah · Permintaan pengurus (D40) · Builder.`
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
