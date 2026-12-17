# Approval Matrix — Desain

Tanggal: 2026-12-29 · Status: **menunggu persetujuan pengurus** · Keputusan baru: D52 (belum ditulis)

## 1. Maksud dan alasan

Persetujuan di aplikasi ini sekarang **tertanam di kode** dan berbeda-beda per proses:

| Proses | Yang berlaku sekarang |
|---|---|
| Pengeluaran kas | Bila nominal ≥ ambang (`expense_approval_threshold`, bawaan Rp 2.000.000) → status `pending_approval`, disetujui **ketua_rw** (atau super_admin) |
| Pembebasan tagihan | Bendahara mengajukan → **ketua_rw/super_admin** menyetujui (dua langkah) |
| Peminjaman aset | Bila aset bertanda `requires_approval` → **ketua_rw/super_admin** memutuskan |
| Batal kuitansi (void) | Bendahara, ketua_rw, atau super_admin langsung, cukup dengan alasan |
| Terbit iuran insidental | Bendahara/super_admin langsung, ke semua rumah sasaran |
| Batal tagihan | Bendahara langsung |

Pengurus ingin **mengatur sendiri** siapa yang harus menyetujui apa, dan di atas nominal berapa, tanpa mengubah kode.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- Satu halaman pengaturan (Super Admin) berisi **matriks**: per proses, per rentang nominal, siapa yang harus menyetujui (satu atau dua tingkat).
- Aturan dipaksa **di database** (bukan hanya di tampilan), dicatat di audit log.
- Bawaan matriks = perilaku sekarang, sehingga tidak ada yang berubah sampai pengurus mengubahnya.
- Penyetuju diberi tahu (push + notifikasi) saat ada yang menunggu; pemohon diberi tahu hasilnya.

**Bukan-tujuan**
- Mesin alur kerja umum (workflow engine) dengan proses yang bisa dibuat sendiri.
- Persetujuan untuk proses non-keuangan (pengumuman, kegiatan, voting).
- Lebih dari dua tingkat persetujuan.

**Anti-tujuan:** satu orang menyetujui permintaannya sendiri; satu orang mengisi dua tingkat sekaligus; Super Admin mengunci seluruh perumahan karena aturan tanpa penyetuju; aturan diubah diam-diam.

## 3. Cakupan awal (usulan saya)

Lima proses yang menyangkut uang atau aset warga:
1. **Pengeluaran kas** (bertingkat menurut nominal).
2. **Pembebasan tagihan** (bertingkat menurut nominal tagihan).
3. **Batal kuitansi** (kini tanpa persetujuan; risiko T11 "bendahara curang").
4. **Terbit iuran insidental** (total = nominal × jumlah rumah; berdampak ke seluruh warga).
5. **Peminjaman aset** (per aset; menggantikan kotak `requires_approval` dengan aturan matriks).

Ditunda: batal tagihan satuan, tutup buku periode, verifikasi pembayaran (sudah dijaga pemisahan tugas dan pengecekan AI).

## 4. Pendekatan

1. **Lapisan aturan di atas alur yang ada (dipilih).** Tabel `approval_rules` memuat matriks; satu fungsi `private.approval_chain(estate, subject, amount)` mengembalikan tingkat dan peran yang diperlukan. Tiap RPC yang sudah ada (pengeluaran, pembebasan, void, terbit iuran, pinjam aset) memanggilnya untuk memutuskan perlu persetujuan atau tidak, dan siapa yang boleh menyetujui. Keputusan dicatat di tabel log `approval_steps`. Perubahan di tiap alur kecil, risiko terkendali.
2. **Mesin persetujuan generik** (tabel `approval_requests` untuk semua proses, tiap alur diganti). Paling rapi, tetapi menulis ulang lima alur uang sekaligus; risiko regresi tinggi untuk pekerjaan ini.
3. **Hanya ambang dan satu penyetuju per proses.** Paling kecil, tetapi bukan matriks (tanpa tingkat dan rentang), dan tidak menjawab kebutuhan "menurut peran".

## 5. Rancangan

**Data**
- `approval_rules (id, estate_id, subject, amount_from bigint default 0, amount_to bigint null, level smallint 1..2, approver_role app_role, is_active)`. Satu baris = satu tingkat untuk satu rentang. Contoh: pengeluaran 0–1.999.999: tanpa baris (tidak perlu persetujuan); 2.000.000–9.999.999: tingkat 1 `ketua_rw`; ≥ 10.000.000: tingkat 1 `ketua_rw`, tingkat 2 `super_admin`.
- `approval_steps (id, estate_id, subject, ref_table, ref_id, level, approver_role, decided_by, decision, reason, decided_at)`: catatan keputusan (tidak pernah dihapus).
- Peran yang boleh jadi penyetuju: `ketua_rw`, `sekretaris`, `bendahara`, `super_admin`. Tidak boleh `warga`/`security`.

**Aturan keras (di database)**
- Pemohon tidak boleh menyetujui permintaannya sendiri.
- Orang yang sama tidak boleh menyetujui dua tingkat pada satu permintaan.
- Rentang tidak boleh tumpang tindih atau berlubang untuk satu proses; simpan ditolak bila ada.
- Matriks harus punya minimal satu pemegang peran aktif untuk setiap penyetuju (peringatan di halaman; simpan ditolak bila peran tidak dipegang siapa pun, kecuali `super_admin`).
- `super_admin` selalu dapat menggantikan penyetuju yang tidak ada, tetapi tetap tidak boleh menyetujui permintaannya sendiri.
- Mengubah matriks: hanya Super Admin dengan MFA, dicatat di audit log, dan ketua_rw diberi tahu.

**Antarmuka**
- Admin → Pengaturan → **Matriks Persetujuan**: satu kartu per proses, berisi tabel rentang nominal, tingkat, dan penyetuju, tombol tambah/ubah/hapus baris, tombol "Kembalikan ke bawaan", dan ringkasan kalimat ("Pengeluaran Rp 2 jt–Rp 10 jt: disetujui Ketua RW").
- Antrean persetujuan: halaman yang ada (kas, pembebasan, pinjaman) menampilkan "Menunggu tingkat 1 (Ketua RW)", tombol Setujui/Tolak hanya bagi peran yang diminta.

**Pengujian**: pgTAP (fungsi `approval_chain` untuk rentang batas, tingkat, pemisahan tugas, tolak sendiri, tolak dua tingkat orang sama, matriks tumpang tindih, perilaku bawaan sama dengan sekarang pada setiap proses, isolasi antar-perumahan, hanya Super Admin yang bisa mengubah); Vitest (halaman matriks, validasi rentang, ringkasan kalimat).

## 6. Yang saya putuskan sebagai perancang (mohon dikoreksi)

- Pendekatan 1 (lapisan aturan), bukan mesin generik.
- Lima proses di §3, maksimal dua tingkat.
- Hanya Super Admin yang mengubah matriks, dengan MFA dan audit.
- Bawaan = perilaku sekarang; **batal kuitansi dan terbit iuran insidental** ditambahkan dengan bawaan "tanpa persetujuan" supaya perilaku tidak berubah diam-diam, dan pengurus yang menyalakannya.
- Pinjam aset: aturan per proses (bukan per aset) dengan pengecualian per aset yang tetap memakai kotak `requires_approval` sebagai "wajib" bila menyala.

## 7. Pertanyaan untuk pengurus

1. Apakah lima proses di §3 sudah tepat, atau ada yang ingin ditambah/dikurangi?
2. Cukup satu tingkat persetujuan, atau perlu dua tingkat (mis. pengeluaran besar: Ketua RW lalu Super Admin)?
3. Bolehkah ketua_rt ikut jadi penyetuju (mis. pembebasan tagihan untuk RT-nya saja)? Usulan saya: tidak pada awalnya.
