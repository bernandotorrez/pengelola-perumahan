# Runbook — Insiden Kebocoran / Kegagalan Pelindungan Data Pribadi

> Dasar: UU No. 27/2022 (PDP) Pasal 46 — pemberitahuan tertulis kepada subjek data paling lambat **3 × 24 jam** sejak kegagalan pelindungan diketahui. Rujukan teknis: `docs/05-security.md`.

## Peran
| Peran | Siapa | Tugas |
|---|---|---|
| Koordinator insiden | super_admin (pengurus TI) | Memimpin, memutuskan langkah teknis |
| Kontak privasi (PPDP) | Ditunjuk pengurus (default: sekretaris) | Penilaian dampak, pemberitahuan warga |
| Ketua RW | ketua_rw | Persetujuan komunikasi resmi |

## Pemicu (contoh)
- Peringatan anomali `security.alert` (mis. > 10 buka NIK/hari oleh satu akun).
- Laporan warga bahwa datanya terlihat oleh orang lain.
- Kunci `service_role`, password dashboard Supabase, atau kunci Vault diduga bocor.
- Perangkat pengurus/security hilang dalam keadaan login.
- Kesalahan RLS ditemukan (data rumah/RT lain terbaca).

## Langkah

### Jam 0–2: Bendung
1. Catat waktu diketahui (T0) di `docs/runbooks/log-insiden/YYYY-MM-DD.md` (buat file).
2. Sesuai jenis:
   - **Akun pengurus/security dibajak / perangkat hilang** → `/admin/pengaturan/peran`: cabut peran; Edge Function `admin-signout-user` untuk semua sesi; minta pemilik reset password + MFA ulang.
   - **`service_role` key bocor** → Supabase Dashboard → Settings → API → *Rotate* JWT secret/keys; perbarui secret Edge Functions & GitHub; deploy ulang.
   - **Kunci Vault NIK diduga bocor** → jalankan `rotasi-kunci.md`.
   - **Kesalahan RLS** → hotfix migration yang menutup policy (boleh menonaktifkan fitur terkait sementara: sembunyikan menu + `revoke select` tabel); jalankan `supabase test db`.
3. Simpan bukti: ekspor `audit_logs`, `sensitive_access_logs`, log Supabase (Auth, API, Edge) rentang waktu terkait ke folder privat pengurus. Jangan hapus log.

### Jam 2–24: Nilai dampak
4. Tentukan: data apa (NIK? KK? nomor HP? tagihan? tamu?), berapa subjek, rentang waktu, siapa pelaku (jika diketahui).
5. Query bantu (SQL Editor, akun berwenang):
   ```sql
   select actor_id, count(*), min(created_at), max(created_at)
   from public.sensitive_access_logs
   where created_at between :mulai and :selesai group by actor_id;
   ```
6. Putuskan apakah termasuk kegagalan pelindungan yang wajib diberitahukan (default: **ya** bila data pribadi terbaca pihak tidak berwenang).

### Paling lambat T0 + 72 jam: Beri tahu
7. Kirim pemberitahuan tertulis ke warga terdampak (email + notifikasi aplikasi + pengumuman bila luas) memakai templat di bawah.
8. Jika berdampak luas/serius, pertimbangkan laporan ke lembaga pelaksana PDP sesuai ketentuan yang berlaku saat itu.

### Setelah: Pulihkan & pelajari
9. Perbaikan permanen + test pgTAP yang mereproduksi celah.
10. Rapat evaluasi pengurus ≤ 14 hari; catat pelajaran di log insiden; perbarui `05-security.md` bila perlu.

## Templat Pemberitahuan
> **Pemberitahuan Insiden Data Pribadi — [Nama Perumahan]**
>
> Bapak/Ibu [Nama] (Rumah [Blok-No]),
>
> Pada [tanggal, jam] kami mengetahui bahwa [uraian singkat kejadian]. Data yang terdampak: [jenis data]. Data yang **tidak** terdampak: [mis. bukti transfer, password].
>
> Langkah yang sudah kami lakukan: [daftar]. Saran untuk Bapak/Ibu: [mis. waspada telepon/pesan yang mengatasnamakan pengurus; ganti password aplikasi].
>
> Pertanyaan dapat disampaikan ke [nama kontak privasi], [nomor/email].
>
> Hormat kami, Pengurus [Nama Perumahan]
