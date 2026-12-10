# Runbook — Serah Terima Pengurus (Pergantian Periode / Peran)

> Rujukan: `docs/01-prd.md` §2.2, `docs/05-security.md` §3, RPC `grant_role`/`revoke_role`, Edge Function `invite-staff`.

## Prinsip
- Peran melekat pada **akun orang**, bukan jabatan; pergantian = cabut dari orang lama, beri ke orang baru.
- Harus selalu ada **minimal satu** `super_admin` aktif (RPC menolak mencabut yang terakhir) — disarankan dua.
- Data & riwayat (audit, kuitansi, notulen) **tidak** berpindah tangan; tetap tersimpan atas nama pelaku aslinya.

## Checklist (dilakukan super_admin dengan sesi MFA)

### Sebelum hari serah terima
- [ ] Bendahara lama: selesaikan antrean verifikasi pembayaran, setujui/tolak transaksi pending, **tutup buku** bulan terakhir.
- [ ] Sekretaris lama: publikasikan notulen yang tertunda; pastikan dokumen penting ada di folder Dokumen.
- [ ] Ketua RT lama: selesaikan antrean verifikasi KK.
- [ ] Koordinator security: jadwal bulan berikutnya sudah dibuat.
- [ ] Pengurus baru sudah punya akun (warga → otomatis; non-warga → undangan staf `invite-staff`).

### Hari serah terima
- [ ] `grant_role` peran baru ke pengurus baru (ketua_rt dengan `rt_id` yang benar).
- [ ] Pengurus baru login, mengaktifkan MFA, membuka menu pengurus (uji akses).
- [ ] `revoke_role` peran lama; jalankan `admin-signout-user` untuk pengurus lama agar sesi lama berakhir.
- [ ] Bila bendahara berganti: perbarui `account_holder`/rekening tujuan bila rekening paguyuban berganti nama; cek `estate_settings.default_payment_cash_account_id`.
- [ ] Bila pemegang akses dashboard Supabase berganti: undang orang baru ke organisasi Supabase (MFA wajib), keluarkan orang lama, **pertimbangkan rotasi kunci** (`rotasi-kunci.md`) dan rotasi `service_role` key.
- [ ] Perbarui Kebijakan Privasi bila kontak privasi (PPDP) berganti; naikkan `privacy_policy_version` jika isi berubah material.
- [ ] Buat pengumuman "Susunan pengurus baru" (kategori umum).

### Sesudah (≤ 7 hari)
- [ ] super_admin meninjau `/admin/audit` untuk aktivitas akun lama setelah tanggal pencabutan (harus kosong).
- [ ] Simpan SK pengurus baru di Dokumen → SK Pengurus.
