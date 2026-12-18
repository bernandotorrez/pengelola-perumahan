# Iklan UMKM Berbayar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** DISETUJUI pemilik produk (asumsi §6 diterima). Task 1 (T3.20) dan Task 2 (T3.21) selesai; berikutnya Task 3 (T3.22).

**Goal:** Pemilik usaha UMKM yang sudah aktif di direktori dapat memasang **iklan** untuk beberapa hari. Tarif per hari ditentukan pengurus dan dibayar ke kas perumahan lewat alur pembayaran yang sudah ada. Iklan yang sudah lunas tampil di **dasbor (beranda) warga** selama masa tayang dan, bila dipilih, dikirim sebagai **push notifikasi** ke warga.

**Contoh baku (tes penerimaan):** tarif Rp 5.000/hari, push Rp 25.000 per iklan. Usaha "Kue Sari" memesan 7 hari dengan push: 7 × 5.000 + 25.000 = **Rp 60.000**. Pengurus menyetujui isi iklan → muncul tagihan Rp 60.000 → bendahara menyetujui bukti transfer → iklan tayang dari tanggal mulai selama 7 hari, push terkirim sekali di hari pertama, dan Rp 60.000 tercatat di kas kategori "Iklan UMKM".

## 1. Keadaan sekarang (hasil telaah kode)

| Hal | Kenyataan | Dampak |
|---|---|---|
| UMKM | `businesses` + `business_products`, moderasi `draft → pending_review → active` oleh sekretaris/ketua RW/super admin (`20261212000500_umkm.sql`); hanya usaha `active` tampil di direktori. D26: tanpa transaksi di aplikasi | Iklan hanya boleh untuk usaha `active`; isi iklan juga dimoderasi |
| Tagihan non-IPL | `bills.bill_type` (`ipl`,`levy`,`asset_rental`); sewa aset membuat tagihan lewat `private.create_asset_rental_bill`, dibayar lewat alur pembayaran biasa (bukti transfer → verifikasi bendahara → kuitansi → buku kas) | **Iklan memakai jalur yang sama**: tipe tagihan baru `umkm_ad`. Tidak perlu alur bayar baru |
| Buku kas | `approve_payment` dan `record_cash_payment` memetakan `bill_type` ke kategori kas (`ipl`, `levy`, `asset_rental`); kategori sistem dibuat di `private.seed_estate_defaults` (`20261216010100`) dan `seed.sql` | Tambah kategori sistem `umkm_ad` ("Iklan UMKM") untuk semua perumahan dan perluas pemetaan |
| Notifikasi & push | `private.notify_users(estate, user_ids, category, …)` menulis `notifications` dan meminta push; preferensi per kategori (`notification_preferences`, daftar kategori di `NotificationsPage.tsx`) | Kategori baru `umkm_ad`; warga bisa mematikan push iklan (tidak terkunci seperti `panic`/`billing`) |
| Beranda warga | `ResidentHomePage` + widget (`ResidentAnnouncementsWidget`, `ResidentAgenda`, …) | Widget baru "Iklan UMKM" |
| Pengaturan keuangan | `estate_settings` + `update_finance_settings` (bendahara/super admin, MFA) | Tarif iklan ikut di sini |
| Cron | `pg_cron` + `private.*` + `job_runs`, per perumahan dan zona waktunya | Pekerjaan harian: aktifkan, akhiri, kirim push |

## 2. Rancangan

### 2.1 Siklus hidup iklan

```
draft ──ajukan──▶ pending_review ──setujui──▶ awaiting_payment ──lunas──▶ scheduled ──tanggal mulai──▶ active ──tanggal akhir──▶ ended
                       │                            │                          │                          │
                       └──tolak (alasan)──▶ rejected│                          └──void kuitansi / ditarik pengurus──▶ cancelled
                                                    └──lewat batas bayar / dibatalkan pemilik──▶ expired / cancelled
```

1. **Pemilik** (penghuni verifikasi, pemilik usaha `active`) menulis iklan: judul (≤ 60), teks (≤ 140), gambar (salah satu foto usaha atau produk), tanggal mulai, jumlah hari (batas pengurus), pilihan **push** (bila pengurus menyediakannya). Layar menampilkan total harga sebelum diajukan.
2. **Moderasi** oleh peran yang sama dengan moderasi usaha (sekretaris, ketua RW, super admin; MFA). Saat disetujui, **harga dikunci** (tarif hari itu disalin ke iklan) dan satu tagihan `umkm_ad` dibuat atas rumah usaha dengan jatuh tempo = pengaturan batas bayar. Tolak wajib beralasan.
3. **Bayar**: tagihan muncul di "Tagihan" pemilik; transfer + unggah bukti (atau tunai ke bendahara) seperti biasa. Begitu tagihan `paid`, sebuah trigger menetapkan `starts_on = max(tanggal mulai pilihan, hari ini)` dan `ends_on = starts_on + hari − 1` (jumlah hari yang dibayar tidak berkurang bila terlambat bayar) dan iklan menjadi `scheduled`/`active`.
4. **Tayang**: pekerjaan harian per perumahan (zona waktu perumahan) mengubah `scheduled → active` pada `starts_on`, `active → ended` setelah `ends_on`, dan `awaiting_payment → expired` melewati jatuh tempo (tagihan dibatalkan `cancelled`, tidak dihapus).
5. **Void kuitansi** (`private.do_void_receipt`) atas tagihan iklan menghentikan iklan (`cancelled`); selebihnya tidak ada pengembalian dana otomatis (§6 #5).

### 2.2 Data (migration baru; migration lama tidak diubah)

- `ALTER TYPE public.bill_type ADD VALUE 'umkm_ad'` **di berkas migration sendiri** (nilai enum baru tidak bisa dipakai dalam transaksi yang sama).
- `bills.ad_id uuid` + `check (bill_type <> 'umkm_ad' or ad_id is not null)` + indeks unik satu tagihan aktif per iklan.
- `business_ads`: `id`, `estate_id`, `business_id` (FK komposit `(estate_id, business_id)`), `owner_id`, `title`, `body`, `image_path` (harus path foto usaha/produk yang sudah ada), `requested_start date`, `days smallint`, `with_push boolean`, `price_per_day bigint`, `push_price bigint`, `total_amount bigint` (dikunci saat disetujui), `status` (enum teks seperti rencana siklus), `starts_on`, `ends_on`, `pushed_at timestamptz`, `reviewed_by/at`, `rejection_reason`, `bill_id`, `created_at/updated_at`. Uang `bigint`; tanggal `date`; waktu `timestamptz`.
- `estate_settings`: `ad_enabled boolean default false`, `ad_price_per_day bigint default 0`, `ad_push_price bigint default 0` (0 = push tidak ditawarkan), `ad_min_days default 1`, `ad_max_days default 30`, `ad_max_concurrent smallint default 5` (jumlah iklan tayang bersamaan), `ad_payment_due_days default 3`. Semua diatur lewat `update_ad_settings` (RPC sendiri, lihat catatan T3.20).
- Kategori kas sistem `umkm_ad` ("Iklan UMKM", masuk) untuk semua perumahan yang ada dan di `private.seed_estate_defaults`/`seed.sql`.
- Tabel ber-RLS **enabled + force**, tanpa policy tulis (semua tulis lewat RPC `security definer`): pemilik melihat iklan miliknya; moderator dan bendahara melihat semua di perumahannya; warga hanya melihat iklan `active` milik usaha yang masih `active`. Tidak ada `DELETE`.

### 2.3 RPC & pekerjaan terjadwal

| Fungsi | Isi |
|---|---|
| `create_business_ad`, `update_business_ad`, `submit_business_ad`, `cancel_business_ad` | Hanya pemilik; hanya saat `draft`/`rejected`; validasi panjang teks, hari dalam batas, gambar milik usaha itu, `ad_enabled` |
| `get_ad_quote(p_days, p_with_push)` | Hitung harga dengan tarif berlaku (dipakai layar pengajuan) |
| `get_ad_availability(p_from, p_to)` | Per hari: terpakai/maksimum slot; dipakai layar pengajuan dan saat persetujuan |
| `moderate_business_ad(id, decision, reason)` | Pengurus + MFA. Menolak persetujuan bila ada hari yang melebihi `ad_max_concurrent` (`ads.no_slot`); mengunci harga; membuat tagihan; memberi tahu pemilik |
| Trigger `private.activate_ad_on_bill_paid` (`bills` after update status) | Tagihan `umkm_ad` → `paid`: set tanggal tayang, status, notifikasi ke pemilik |
| `list_active_ads()` | Untuk beranda: iklan `active` hari ini; urutan diacak per hari per pengguna (adil), tanpa data pemilik |
| `private.run_ad_daily(estate, today)` + cron | Aktifkan/akhiri/kedaluwarsa; **kirim push** untuk iklan `with_push` yang baru `active` dan `pushed_at is null` |
| `get_ad_report(from, to)` | Pemasukan iklan dan jumlah iklan per status untuk pengurus |

Push: satu push per iklan pada hari pertama tayang, ke seluruh warga terverifikasi (kecuali pemilik) lewat `notify_users(..., 'umkm_ad', title = 'Iklan · ' || nama usaha, body = judul, link = '/umkm/{business_id}')`; tertunda ke jam 08.00–20.00 waktu perumahan; maksimal **2 push iklan per warga per hari** (iklan lain digeser ke hari berikutnya selama masih dalam masa tayang). Teks selalu diberi label "Iklan" dan tidak boleh memuat tautan luar (validasi).

### 2.4 Antarmuka

- **Warga (beranda)**: kartu/carousel "Iklan UMKM" berlabel "Iklan" (gambar, judul, teks, tombol "Lihat usaha" ke `/umkm/{id}`); disembunyikan bila tidak ada iklan; tidak mengganggu tombol darurat; teks via i18n; gambar ber-`alt`; axe bersih.
- **Pemilik usaha** (`/umkm/usaha-saya`): tab/tombol "Pasang iklan": form + pratinjau + total harga + ketersediaan tanggal; daftar iklan dengan status dan tautan bayar tagihan.
- **Pengurus** (`/admin/umkm/iklan`, entri `ADMIN_ACCESS` di `navigation.ts`): antrean moderasi, daftar semua iklan, pendapatan, dan **pengaturan tarif** (tarif/hari, tarif push, hari min/maks, slot bersamaan, batas bayar, sakelar aktif). Hanya bendahara/super admin yang mengubah tarif (MFA); moderator hanya moderasi.
- **Preferensi notifikasi**: kategori "Iklan UMKM" bisa dimatikan warga.

## 3. Constraints global

- Ikuti `AGENTS.md`: satu tugas = satu PR kecil berjudul `[T3.xx] …`; tanpa dependensi baru; migration lama tidak diubah; tidak menjalankan migration ke staging/produksi; `pnpm gen:types`.
- 🔒 RLS + pgTAP RLS untuk tabel baru; `estate_id` di semua baris; RPC `security definer`, `set search_path = ''`, `revoke … from public, anon`; MFA `aal2` + `has_role_fresh` untuk RPC pengurus; tidak ada `DELETE` data keuangan (tagihan dibatalkan, bukan dihapus).
- Dua fungsi bayar (`approve_payment`, `record_cash_payment`) **juga diubah oleh rencana cicilan** (`2027-01-10-cicilan-ipl.md`, T1.34). Pemetaan kategori kas diganti fungsi bersama `private.bill_cash_category_code(bill_type)` supaya perubahan di tiap rencana kecil; pihak yang digabung belakangan **menyalin definisi terbaru** dari migration yang sudah masuk, bukan versi awal.
- Fitur mati bawaan (`ad_enabled = false`): perilaku perumahan yang ada tidak berubah.
- Penyisipan konten warga ke push: teks diperlakukan sebagai data, dipotong, tanpa markup; moderasi wajib sebelum tayang.
- WCAG 2.2 AA; UI bahasa Indonesia lewat i18n; kode dan commit bahasa Inggris; ikon dari `@/components/icons`, tanpa emoji.

## 4. Tugas

### Task 1 — T3.20 Skema iklan, pengaturan tarif, kategori kas
**Files:** Create `supabase/migrations/20270112010100_ad_bill_type.sql` (hanya nilai enum), `20270112020100_business_ads_schema.sql`, `supabase/tests/140_business_ads_schema.test.sql`.
> **Selesai (T3.20)** — migration `20270112010100_ad_bill_type.sql` (nilai enum, berdiri sendiri) dan `20270112020100_business_ads_schema.sql`; tes `140_business_ads_schema.test.sql` (54 asersi); suite penuh lulus (116 berkas), tipe digenerate ulang, tsc dan eslint bersih. Penyimpangan dari rancangan:
> 1. **Tarif lewat RPC sendiri `update_ad_settings(jsonb)`**, bukan `update_finance_settings`. Fungsi itu ditulis ulang utuh oleh tiap perubahan (rencana cicilan juga mengubahnya), jadi dipisah agar penggabungan tidak saling menimpa. Penjaga sama: bendahara/super admin, peran segar, MFA. Kode galat baru: `ads.days_range_invalid`, `ads.price_required`.
> 2. Tabel punya pemeriksaan tambahan: total terkunci harus sama dengan `hari × tarif (+ push)`; status `scheduled/active/ended` wajib bertanggal; `ad_enabled` mensyaratkan tarif > 0.
> 3. Kategori kas `umkm_ad` menjadi kategori sistem ke-18; tes 078 dan 080 (angka 17 → 18, pemasukan 7 → 8), `seed.sql`, dan dua kalimat di docs ikut disesuaikan.

- [x] Tes dulu (RED): tabel/constraint, RLS (pemilik, moderator, bendahara, warga hanya `active`, estate lain nol), tidak bisa `DELETE`, `update_ad_settings` menerima dan memvalidasi tujuh kunci `ad_*` (peran, MFA, batas), kategori `umkm_ad` ada di semua perumahan dan estate baru.
- [ ] Migration; reset; suite penuh; `pnpm gen:types`.

### Task 2 — T3.21 Pengajuan, moderasi, tagihan, aktivasi (database)
**Files:** Create `supabase/migrations/20270112030100_business_ad_rpcs.sql`, `supabase/tests/141_business_ad_flow.test.sql`.
> **Selesai (T3.21)** — migration `20270112030100_business_ad_rpcs.sql`; tes `141_business_ad_flow.test.sql` (54 asersi); suite penuh 117 berkas lulus; tipe digenerate ulang; tsc dan eslint bersih. RPC: `get_ad_quote`, `get_ad_availability`, `save_business_ad`, `submit_business_ad`, `cancel_business_ad`, `moderate_business_ad`, `list_active_ads`. Penyimpangan dari rancangan:
> 1. **`approve_payment`, `record_cash_payment`, dan `do_void_receipt` tidak diubah** (dan `bill_cash_category_code` tidak dibuat). Trigger pada `bills` (`ad_bill_guard` sebelum, `ad_bill_status_changed` sesudah) menjadikan iklan terjadwal/tayang saat tagihan lunas, mencatat kas masuk `umkm_ad` memakai pembayaran yang dialokasikan, dan menghentikan iklan bila kuitansi di-void (tagihan menjadi `cancelled`, bukan `unpaid`). Fungsi-fungsi itu juga ditulis ulang oleh rencana cicilan (T1.34), jadi tidak disentuh lagi di sini.
> 2. **`apply_unit_credits` ditulis ulang** hanya untuk menambah `bill_type <> 'umkm_ad'`: deposit rumah tidak pernah melunasi tagihan iklan (pasangan reklasifikasi kasnya hanya terdefinisi untuk IPL, iuran, sewa).
> 3. Tagihan iklan tidak bisa di-waive (`ads.bill_not_waivable`); pemilik membatalkan lewat `cancel_business_ad`, yang ditolak selagi transfer sedang diverifikasi.
> 4. Gambar iklan harus sudah menjadi milik usaha (logo, galeri, atau foto produk), supaya kebijakan media yang ada sudah cukup dan tidak ada unggahan baru.
> 5. Persetujuan menahan hari (tanggal mulai digeser ke hari ini bila permintaan sudah lewat) dan memakai kunci advisory per perumahan agar dua moderator tidak merebut slot terakhir. Bayar terlambat menggeser mulai ke hari ini dan tetap menayangkan semua hari yang dibayar.
> 6. Audit `bill_type`: kepatuhan dan tunggakan hanya menghitung `ipl`, jadi tagihan iklan tidak masuk. Pengingat jatuh tempo memang berlaku untuk semua tagihan `unpaid` (dipertahankan: pemilik diingatkan membayar).
> 7. Belum ada di sini (masuk Task 3): iklan kedaluwarsa bila tagihan tidak dibayar sampai jatuh tempo (tagihan dibatalkan), serta pengaktifan/pengakhiran harian.

### Task 3 — T3.22 Pekerjaan harian & push
**Files:** Create `supabase/migrations/20270112040100_business_ad_daily.sql`, `supabase/tests/142_business_ad_daily.test.sql`.
- [ ] Tes (RED): aktif/berakhir tepat di tanggalnya menurut zona waktu perumahan; satu push per iklan (idempoten pada pekerjaan yang diulang); penerima = warga terverifikasi tanpa pemilik; batas dua push per warga per hari; preferensi `umkm_ad` dihormati; satu perumahan gagal tidak menghentikan yang lain; perumahan nonaktif dilewati (D42); `job_runs` tercatat.
- [ ] Migration + penjadwalan `pg_cron` (pola `20261216010300_cron_estate_isolation.sql`).

### Task 4 — T3.23 UI beranda warga & preferensi notifikasi
**Files:** Modify `src/features/home/ResidentHomePage.tsx`, `src/features/notifications/NotificationsPage.tsx`, `src/locales/id.json`; Create `src/features/umkm/ads/ResidentAdsWidget.tsx` + tes.
- [ ] Tes komponen: tidak tampil bila kosong; label "Iklan"; tautan ke usaha; galat memuat tidak merusak beranda. Implementasi; `pnpm lint && pnpm typecheck && pnpm test`.

### Task 5 — T3.24 UI pemilik usaha
**Files:** Create `src/features/umkm/ads/BusinessAdForm.tsx`, `OwnerAdsList.tsx`, `adsApi.ts` + tes; Modify `OwnerBusinessesPage.tsx`.
- [ ] Tes: total harga mengikuti hari dan push; push tersembunyi bila tarifnya 0; tanggal penuh dinonaktifkan; teks > batas ditolak; status dan tautan bayar tampil.

### Task 6 — T3.25 UI pengurus, dokumen, e2e
**Files:** Create `src/features/umkm/ads/AdminAdsPage.tsx`, `AdSettingsCard.tsx`; Modify `navigation.ts`, `e2e/menu-access.spec.ts`, `e2e/umkm.spec.ts`.
- [ ] Antrean moderasi, daftar, laporan pendapatan, pengaturan tarif; menu hanya untuk peran berhak (D40).
- [ ] Dokumen: `01` (fitur F06 + BR baru), `04` §10 dan §7, `05` §4, `06`, `07`, `08` (T3.20–T3.25), `README` D62, `CHANGELOG-DOCS`, panduan pengguna.
- [ ] e2e: pemilik memesan 7 hari dengan push → pengurus menyetujui → bendahara menyetujui bukti → beranda warga menampilkan iklan; axe pada layar baru.

## 5. Risiko

| Risiko | Mitigasi |
|---|---|
| Konten iklan menyesatkan atau spam lewat push | Moderasi wajib, label "Iklan", batas panjang, tanpa tautan luar, batas 2 push/warga/hari, preferensi warga |
| Tabrakan dengan perubahan fungsi bayar rencana cicilan | Fungsi pemetaan kategori bersama; urutan penggabungan dicatat di §3 |
| Tagihan iklan mengotori tunggakan IPL | Audit `bill_type` di Task 2 + tes regresi kepatuhan |
| Slot dijual berlebih | Pemeriksaan kapasitas per hari saat persetujuan, di dalam transaksi dengan kunci baris pengaturan |
| Pemilik membayar lalu usaha ditolak/dinonaktifkan | Iklan berhenti; pengembalian dana manual lewat bendahara (§6 #5) |

## 6. Keputusan terbuka (asumsi saya; mohon dikoreksi)

1. **Cara bayar**: lewat tagihan biasa (transfer + bukti, atau tunai ke bendahara) dan verifikasi bendahara, bukan gateway.
2. **Tarif**: satu tarif per hari untuk tampil di beranda, ditambah satu tarif push per iklan (isi 0 bila pengurus tidak mau menjual push). Alternatif: push dihitung per hari tayang.
3. **Push**: sekali di hari pertama tayang, ke semua warga terverifikasi (bukan per blok/RT), 08.00–20.00.
4. **Moderasi isi iklan sebelum ditagih** (bukan setelah bayar), oleh moderator UMKM yang ada.
5. **Pembatalan dan pengembalian dana**: tidak ada pengembalian otomatis; iklan yang sudah lunas dan tidak jadi tayang diselesaikan manual oleh bendahara (void kuitansi menghentikan iklan).
6. **Kapasitas**: maksimal 5 iklan tayang bersamaan (bisa diatur).
7. **Pelaporan**: v1 hanya pendapatan dan jumlah iklan; jumlah tayang/klik tidak dihitung.
8. **Penyewa/pemilik rumah**: tagihan iklan atas rumah usaha mengikuti aturan tagihan rumah (D12/D29), bukan akun pribadi pemilik usaha.
