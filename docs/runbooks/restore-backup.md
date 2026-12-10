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
3. **Project hilang**: buat project baru (region Singapore) → `supabase db push` migration → restore dump mingguan → set Vault (kunci dari pengelola rahasia, nama sama) → konfigurasi Auth (hook, SMTP, template) → restore storage → ganti env frontend & secret Edge Functions → deploy.

## Uji restore triwulanan (checklist)
- [ ] PITR ke project uji pada waktu acak minggu lalu.
- [ ] Jumlah baris tabel kunci (`units`, `households`, `residents`, `bills`, `payments`, `cash_transactions`) cocok dengan perkiraan.
- [ ] Satu NIK bisa dibuka oleh akun Ketua RT uji (membuktikan kunci Vault benar).
- [ ] Saldo `v_cash_balances` sama dengan laporan bulan terakhir yang ditutup.
- [ ] Hapus project uji; catat hasil & durasi di log pemeliharaan.

## Latihan restore lokal

Jalankan `bash scripts/rehearse-local-restore.sh` dari root repo saat stack Supabase lokal menggunakan seed sintetis dan tidak sedang menjalankan alur yang menulis data. Skrip membuat arsip sementara dan memulihkannya ke database terpisah pada kontainer lokal. Database uji, arsip, dan berkas sementara dibersihkan setelah latihan. Pemeriksaan membandingkan jumlah baris, kebijakan RLS, dan saldo kas. Arsip mengeluarkan Vault serta sesi aktif. Latihan ini mencakup metadata Storage. Checklist produksi di atas mencakup PITR, pemulihan kunci, izin layanan, cron, serta objek Storage.

**Catatan 11 Desember 2026** — Latihan lokal lulus. Hasil restore cocok untuk 60 rumah, 8 KK, 11 warga, 6 tagihan, 4 pembayaran, 4 kuitansi, 4 transaksi kas, 60 kebijakan RLS, dan saldo Rp 28.100.000. Data yang dipakai berasal dari seed dan pengujian lokal.
