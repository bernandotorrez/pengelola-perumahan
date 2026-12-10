# Runbook — Rotasi Kunci Enkripsi NIK/KK (Supabase Vault)

> Kapan: dugaan kebocoran kunci, pergantian pemegang akses dashboard Supabase, atau rutin setiap 12 bulan. Rujukan: `docs/05-security.md` §5, `docs/04-database-schema.md` §5a.

## Prasyarat
- Dikerjakan oleh pemegang akses dashboard Supabase produksi (maks 2 orang, MFA aktif).
- Backup terbaru sudah ada (PITR aktif / backup harian < 24 jam).
- Jendela pemeliharaan diumumkan (fitur buka/isi NIK dinonaktifkan ±15 menit).

## Langkah
1. **Bekukan penulisan identitas**: set `app_config` key `identity_maintenance` = `true` (RPC `set_resident_identity`, `reveal_resident_identity`, dan versi KK memeriksa flag ini dan menolak dengan `identity.maintenance`).
2. **Buat kunci baru** (SQL Editor):
   ```sql
   select vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'), 'identity_encryption_key_v2');
   select vault.create_secret(encode(extensions.gen_random_bytes(32),'base64'), 'identity_hmac_key_v2');
   ```
3. **Enkripsi ulang** dalam satu transaksi (fungsi `private.reencrypt_identities(p_old_suffix text, p_new_suffix text)` — dibuat bersama migration identitas; dekripsi dengan kunci lama, enkripsi + HMAC dengan kunci baru, untuk `private.resident_identities` dan `private.household_identities`). Verifikasi jumlah baris sebelum = sesudah, dan 5 sampel acak dapat didekripsi dengan kunci baru.
4. **Alihkan nama kunci aktif**: `app_config` key `identity_key_version` = `"v2"` (fungsi enkripsi membaca nama secret `identity_encryption_key_<versi>`).
5. **Hapus kunci lama** setelah 7 hari tanpa masalah: `delete from vault.secrets where name in ('identity_encryption_key', 'identity_hmac_key');` (atau versi sebelumnya).
6. Set `identity_maintenance` = `false`. Catat rotasi di `docs/runbooks/log-insiden/` atau log pemeliharaan.

## Uji pasca-rotasi
- Ketua RT uji membuka NIK satu warga RT-nya → berhasil, tercatat di `sensitive_access_logs`.
- Kepala KK uji menyimpan NIK duplikat milik rumah lain → ditolak `residents.nik_duplicate` (membuktikan HMAC baru konsisten).

> Catatan implementasi (untuk builder Fase 1, T1.04): sediakan `identity_key_version`, flag `identity_maintenance`, dan `private.reencrypt_identities` sejak awal agar runbook ini dapat dijalankan.
