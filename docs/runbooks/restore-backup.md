# Runbook — Backup & Restore

> NFR-11: backup harian/PITR, uji restore tiap 3 bulan. Rujukan: `docs/02-arsitektur.md` §7.

## Strategi
| Lapis | Mekanisme | Retensi |
|---|---|---|
| 1 | Supabase Pro backup harian otomatis | 7 hari |
| 2 | **PITR add-on** (disarankan) | 7 hari, granular per detik |
| 3 | Ekspor mingguan `pg_dump` (GitHub Action terjadwal) → bucket penyimpanan terpisah (mis. Cloudflare R2), terenkripsi `age`/`gpg` | 12 minggu |
| 4 | Storage objects (bukti transfer, dokumen): sinkron mingguan `rclone` → bucket terpisah | 12 minggu |

> Ekspor mingguan berisi ciphertext NIK (bukan teks biasa) — kunci Vault **tidak** ikut diekspor; simpan salinan kunci Vault terpisah di pengelola rahasia pemegang akses (mis. 1Password) agar restore ke project baru tetap bisa mendekripsi.

## Restore — kasus umum
1. **Salah hapus/ubah data sebagian** (mis. impor rumah keliru): pakai PITR ke **project baru** (bukan menimpa produksi) pada waktu sebelum kejadian → ekspor baris yang dibutuhkan → impor ke produksi via SQL terkontrol → catat di audit.
2. **Kerusakan menyeluruh**: Dashboard → Database → Backups → Restore (PITR/harian) ke produksi setelah pengumuman pemeliharaan. Setelah restore: jalankan `pnpm exec supabase db push --remote="<project-ref>" --dry-run --skip-vault` untuk memastikan migration sinkron, cek cron (`select * from cron.job`), cek hook auth aktif, uji login & alur kritis (bayar, panic).
3. **Project hilang.** Buat project baru di Singapura, terapkan migrasi lewat workflow rilis, lalu pulihkan salinan mingguan. Isi Vault dari pengelola rahasia dengan nama kunci yang sama. Konfigurasikan Auth, SMTP, hook, template email, dan secret Edge Functions. Uji login dan akses objek sebelum mengalihkan aplikasi ke project baru.

## Salinan mingguan produksi

Workflow [Backup Production](../../.github/workflows/backup-production.yml) berjalan Minggu pukul 08.17 WIB dan dapat dijalankan manual dari `main`. Workflow memakai environment GitHub `production-backup`. Pengurus membatasi environment ke `main` dan memasang konfigurasi berikut sebelum mengaktifkan variabel repo `ENABLE_PROD_BACKUP=true`.

| Lokasi | Nama | Isi |
|---|---|---|
| Secret environment | `BACKUP_DB_HOST`, `BACKUP_DB_PORT`, `BACKUP_DB_USER`, `BACKUP_DB_PASSWORD` | Koneksi Postgres yang berwenang membaca tabel cadangan. Workflow memakai klien PostgreSQL 17 dan TLS `verify-full`. |
| Secret environment | `BACKUP_GPG_PUBLIC_KEY` | Kunci publik OpenPGP untuk mengenkripsi arsip database. Simpan kunci privat pemulihan di pengelola rahasia pengurus. |
| Variabel environment | `BACKUP_GPG_RECIPIENT` | Sidik jari dari kunci publik tersebut. |
| Secret environment | `BACKUP_RCLONE_CONFIG` | Konfigurasi tiga remote di bawah. |
| Variabel repo, bila diperlukan | `PROD_BACKUP_RUNNER` | Label runner Linux dengan Docker dan akses ke database sesuai pembatasan jaringan proyek. |

- Remote `supabase` memakai backend S3 dengan endpoint, region, dan kredensial Storage dari Supabase Dashboard. [Dokumentasi autentikasi S3](https://supabase.com/docs/guides/storage/s3/authentication).
- Remote `database_backup` menunjuk ke bucket arsip database. Contohnya, pakai backend `alias` dengan `remote = r2:<bucket-database>` apabila remote `r2` sudah dikonfigurasi.
- Remote `storage_backup` memakai backend `crypt` yang menunjuk ke bucket objek cadangan terpisah, misalnya `remote = r2:<bucket-storage>`. Simpan konfigurasi pemulihan crypt di pengelola rahasia. [Dokumentasi rclone crypt](https://rclone.org/crypt/).
- Terapkan aturan kedaluwarsa 84 hari pada kedua bucket arsip sesuai retensi 12 minggu. [Panduan lifecycle Cloudflare R2](https://developers.cloudflare.com/r2/buckets/object-lifecycles/).

Setiap run membuat direktori snapshot baru. Workflow menyalin objek `payment-proofs`, `documents`, dan `announcement-files` sebelum mengunggah `database.dump.gpg`. Keberadaan arsip database menandakan ketiga penyalinan selesai. Arsip berisi data aplikasi serta akun, identitas login, dan faktor MFA Auth. Vault, sesi aktif, dan token sekali pakai dikeluarkan.

### Pulihkan salinan mingguan

Pilih satu snapshot yang memiliki `database.dump.gpg`. Unduh arsip terenkripsi ke lokasi privat dan buka dengan kunci pengurus. Terapkan migrasi ke project uji baru melalui CI. Jalankan restore data pada target kosong sebelum menjalankan seed perumahan.

```sh
gpg --output database.dump --decrypt database.dump.gpg
PGSERVICE=warga-kir-restore PGOPTIONS='-c session_replication_role=replica' \
  pg_restore --data-only --no-owner --no-privileges --exit-on-error \
    --single-transaction --dbname=postgres database.dump
```

Gunakan remote rclone target yang menunjuk ke project uji. Untuk setiap bucket, salin `storage_backup:<snapshot>/<bucket>` ke `supabase_restore:<bucket>`. Periksa sampel bukti transfer, dokumen, dan lampiran. Waktu ekspor Postgres dan penyalinan objek berbeda, jadi cocokkan objek dengan data aplikasi saat uji restore. Hapus arsip yang sudah didekripsi setelah pengujian. [Panduan restore logis Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## Uji restore triwulanan (checklist)
- [ ] PITR ke project uji pada waktu acak minggu lalu.
- [ ] Jumlah baris tabel kunci (`units`, `households`, `residents`, `bills`, `payments`, `cash_transactions`) cocok dengan perkiraan.
- [ ] Satu NIK bisa dibuka oleh akun Ketua RT uji (membuktikan kunci Vault benar).
- [ ] Saldo `v_cash_balances` sama dengan laporan bulan terakhir yang ditutup.
- [ ] Hapus project uji; catat hasil & durasi di log pemeliharaan.

## Latihan restore lokal

Jalankan `bash scripts/rehearse-local-restore.sh` dari root repo saat stack Supabase lokal menggunakan seed sintetis dan tidak sedang menjalankan alur yang menulis data. Skrip membuat arsip sementara dan memulihkannya ke database terpisah pada kontainer lokal. Database uji, arsip, dan berkas sementara dibersihkan setelah latihan. Pemeriksaan membandingkan jumlah baris, kebijakan RLS, dan saldo kas. Arsip mengeluarkan Vault serta sesi aktif. Latihan ini mencakup metadata Storage. Checklist produksi di atas mencakup PITR, pemulihan kunci, izin layanan, cron, serta objek Storage.

**Catatan 11 Desember 2026** — Latihan lokal lulus. Hasil restore cocok untuk 60 rumah, 8 KK, 11 warga, 6 tagihan, 4 pembayaran, 4 kuitansi, 4 transaksi kas, 60 kebijakan RLS, dan saldo Rp 28.100.000. Data yang dipakai berasal dari seed dan pengujian lokal.
