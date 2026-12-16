# Jadwal Terbit Tagihan IPL Otomatis — Desain

Tanggal: 2026-12-22 · Status: disetujui pengurus, diimplementasikan (tanpa commit) · Keputusan baru: D48 (mengubah BR12.2)

## 1. Maksud dan alasan

Tagihan IPL bulanan terbit otomatis hanya pada tanggal 1 (cron harian pukul 00.05 WIB memeriksa hari lokal
perumahan = 1). Pengurus ingin menentukan tanggal terbitnya sendiri tiap bulan, sehingga Bendahara tidak perlu
menekan "Terbitkan Tagihan Bulan Ini" secara manual.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- Bendahara/Super Admin mengatur **tanggal terbit** (1–28) dan dapat **mematikan** penerbitan otomatis.
- Pada tanggal itu tiap bulan, tagihan IPL **bulan berjalan** terbit otomatis (jatuh tempo tetap `ipl_due_day`).
- Perumahan yang sudah ada tidak berubah perilaku: bawaan tanggal 1, otomatis menyala.
- Halaman Tarif & Penerbitan IPL menampilkan jadwal dan pratinjau kapan terbit berikutnya.

**Bukan-tujuan**
- Menerbitkan untuk bulan berikutnya (diputuskan pengurus: selalu bulan berjalan).
- Mengejar penerbitan yang terlewat bila cron mati pada harinya (tombol manual tetap tersedia dan idempoten).
- Mengubah tagihan yang sudah terbit, atau jam penerbitan (tetap 00.05 WIB untuk zona waktu perumahan).

**Anti-tujuan:** tagihan terbit dua kali; tagihan terbit setelah tanggal jatuh tempo karena salah atur; perumahan lama
tiba-tiba menerbitkan di tanggal lain.

## 3. Pendekatan

1. **Dua kolom baru di `estate_settings` + pemeriksaan tanggal di cron (dipilih).** `ipl_issue_day smallint not null default 1
   check (1..28)` dan `ipl_auto_issue boolean not null default true`. Cron mengganti "hari = 1" menjadi "hari = `ipl_issue_day`"
   untuk perumahan yang `ipl_auto_issue`.
2. Tabel jadwal terpisah. Ditolak: satu aturan per perumahan, tidak perlu tabel baru.
3. Pengejaran otomatis hari yang terlewat. Ditolak: perumahan baru atau tanggal yang baru diubah bisa langsung menerbitkan
   di luar dugaan; `generate_monthly_bills` sudah idempoten sehingga tombol manual cukup sebagai cadangan.

## 4. Rancangan

**Data:** `estate_settings.ipl_issue_day smallint not null default 1 check (ipl_issue_day between 1 and 28)`;
`estate_settings.ipl_auto_issue boolean not null default true`.

**Aturan:** bila `ipl_auto_issue`, tanggal terbit tidak boleh melewati `ipl_due_day` (tagihan tidak boleh terbit setelah
jatuh tempo). `update_finance_settings(p_patch)` menerima kunci baru `ipl_issue_day` dan `ipl_auto_issue`, menghitung nilai
akhir (patch di atas nilai sekarang) lalu menolak `ipl_issue_day > ipl_due_day` dengan kode galat
`finance.issue_day_after_due_day` (P0001); aturan berlaku juga saat hanya `ipl_due_day` yang diubah. Peran dan MFA seperti
sekarang (bendahara/super_admin, aal2).

**Penjadwal:** `private.run_auto_issue_for_estate(p_estate_id uuid, p_today date) returns integer`: bila `ipl_auto_issue` dan
`extract(day from p_today) = ipl_issue_day`, memanggil `public.generate_monthly_bills(estate, date_trunc('month', p_today))`
dan mengembalikan jumlah tagihan terbit, selain itu 0. `private.cron_generate_monthly_bills()` memanggilnya per perumahan aktif
dengan tanggal lokal perumahan (zona waktu perumahan), mempertahankan pencatatan `job_runs` dan penanganan galat per
perumahan seperti sekarang. Jadwal cron (`5 17 * * *`) tidak berubah. Pemisahan fungsi ini membuat jadwal dapat diuji dengan
tanggal buatan (pola `run_billing_reminders_for_estate`).

**Antarmuka:** kartu "Terbitkan Tagihan Bulanan" di halaman Tarif & Penerbitan IPL (Bendahara/Super Admin) memuat bagian
"Jadwal terbit otomatis": sakelar "Terbitkan otomatis", pilihan tanggal 1–28, pratinjau ("Tagihan Januari 2027 terbit otomatis
tanggal 25 Januari 2027, jatuh tempo 10 Januari 2027" dihitung dari tanggal hari ini; bila tanggal bulan ini sudah lewat dan
tagihan bulan ini sudah terbit, pratinjau menunjuk bulan depan; bila tanggal terbit bulan ini sudah lewat dan tagihan belum terbit, kartu memperingatkan bahwa tagihan harus diterbitkan manual; "hari ini" memakai tanggal Jakarta, bukan jam peramban), dan tombol Simpan. Basis data juga menjaga aturan lewat constraint sehingga pembaruan langsung tabel oleh super_admin tidak bisa melanggarnya. Teks lama "setiap tanggal 1" diganti
dinamis. Galat `finance.issue_day_after_due_day` tampil dengan teks jelas, juga di halaman Kas & Rekening bila jatuh tempo
diturunkan di bawah tanggal terbit. Tombol manual tidak berubah.

**Pengujian:** pgTAP (kolom dan bawaan; `run_auto_issue_for_estate` menerbitkan hanya pada tanggal yang cocok, tidak pada
tanggal lain, tidak bila dimatikan, idempoten bila dipanggil dua kali, memakai bulan tanggal itu; validasi
`update_finance_settings`: tanggal 0 dan 29 ditolak, tanggal terbit setelah jatuh tempo ditolak, juga saat jatuh tempo
diturunkan; peran dan MFA; perumahan lain tidak terpengaruh; cron wrapper tetap memakai zona waktu perumahan dan mengisi
`job_runs`). Vitest untuk kartu jadwal (nilai awal dari server, simpan mengirim `ipl_issue_day`/`ipl_auto_issue`, pratinjau
berubah, galat jatuh tempo, peran tanpa hak).

**Dokumen:** `README.md` (D48), `01-prd.md` (BR12.2), `04-database-schema.md`, `07-api-backend.md`, `CHANGELOG-DOCS.md`.

## 5. Keputusan saya sebagai perancang (mohon dikoreksi)

- Tanggal terbit dibatasi 1–28 (seperti jatuh tempo) agar ada di semua bulan.
- Tanggal terbit tidak boleh melewati tanggal jatuh tempo.
- Penerbitan yang terlewat tidak dikejar otomatis; tombol manual adalah cadangannya.
- Pengaturan dapat diubah Bendahara dan Super Admin, sama dengan pengaturan keuangan lain.
