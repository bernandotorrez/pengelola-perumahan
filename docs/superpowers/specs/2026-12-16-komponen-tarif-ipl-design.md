# Komponen Tarif IPL dan Pengecualian per Rumah — Desain

Tanggal: 2026-12-16 · Status: menunggu persetujuan pengurus · Keputusan baru: D45 (mengubah D04)

## 1. Maksud dan alasan

Saat ini IPL hanya satu angka per perumahan (`billing_rates`), sama untuk semua rumah. Satu-satunya
pengaturan per rumah adalah `units.is_billable` (ditagih penuh atau tidak sama sekali).

Kasus yang memicu: sebuah rumah **belum ditempati** tetap harus membayar IPL, **kecuali iuran
sampah**. Contoh: IPL penuh Rp 150.000, dengan Sampah Rp 35.000, sehingga rumah itu membayar
Rp 115.000. Sistem belum bisa mengatur ini. Pembayaran sebagian tidak bisa melunasi satu tagihan
(BR12.5), pembebasan (`waive_bill`) berlaku untuk seluruh tagihan, dan iuran insidental (`levies`)
hanya menyasar RT.

Tujuan: tagihan sesuai layanan yang benar-benar dinikmati rumah itu, tanpa Bendahara mencatat
selisih di luar aplikasi.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- IPL tersusun dari **komponen** bernama dengan jumlah dan nama bebas (1 sampai 12 komponen), diatur
  Bendahara. Contoh: Iuran Kas Rp 20.000 + Iuran Security Rp 95.000 + Iuran Sampah Rp 35.000 = IPL
  penuh Rp 150.000. Contoh ini hanya ilustrasi; sistem tidak mengenal komponen "tetap" seperti Sampah.
  Setiap komponen punya riwayat tarif dan tanggal mulai berlaku sendiri.
- Bendahara dapat **mengecualikan satu rumah dari satu komponen** secara manual, dengan alasan wajib
  dan batas waktu opsional.
- Tagihan bulanan dan tagihan bayar di muka otomatis memakai komponen yang berlaku bagi rumah itu.
- Tagihan dan kuitansi baru menampilkan rincian komponen.
- **Laporan per komponen** untuk pengurus keuangan: per bulan dan per komponen, berapa yang ditagih,
  sudah lunas, belum dibayar, dan dibebaskan (mis. total Iuran Sampah Januari).

**Bukan-tujuan (fase ini)**
- Aturan otomatis menurut status hunian (opsi 2 yang ditolak pengurus). Bisa ditambah kemudian di atas
  struktur yang sama.
- Kategori kas per komponen. Pemasukan di buku kas tetap satu kategori `ipl`; laporan per komponen
  dihitung dari `bill_items`, bukan dari `cash_transactions`.
- Pembayaran sebagian, pembebasan sebagian, dan iuran insidental per rumah.
- Mengubah tagihan yang sudah terbit.

**Anti-tujuan** (kegagalan walau teknisnya jalan): pengecualian yang terlupa dan terus berjalan tanpa
terlihat; Bendahara mengubah nominal tagihan tanpa jejak; tagihan lama berubah diam-diam.

## 3. Pendekatan yang dipertimbangkan

1. **Komponen + pengecualian manual per rumah (dipilih).** Tarif per komponen, satu tagihan per rumah per
   bulan berisi jumlah komponen yang berlaku, rincian disimpan sebagai baris. Pembayaran, kuitansi, dan
   kas tidak berubah bentuk.
2. Satu tagihan per komponen. Ditolak: memecah unique `(unit_id, period)` untuk IPL, melipatgandakan
   daftar tagihan, alokasi pembayaran, dan kuitansi; warga harus memilih tagihan sampah dan IPL terpisah.
3. Tarif per status hunian (usulan pertama). Tidak dipilih pengurus; tidak memisahkan pemasukan sampah.

Pengecualian: pengurus memilih **manual per rumah** (bukan otomatis menurut status hunian).

## 4. Model data (migration baru; migration lama tidak diubah)

Empat file: `supabase/migrations/20261220010100_billing_components_schema.sql`, `…010200_billing_component_rpcs.sql`, `…010300_billing_component_engine.sql`, `…010400_billing_component_report_receipt.sql`. Trigger tambahan: perumahan baru otomatis mendapat komponen `ipl`, dan penyisipan `billing_rates` tanpa `component_id` diisi ke komponen `ipl` (agar `platform_create_estate` dan skrip seed tetap jalan).

**`billing_components`**: `id`, `estate_id`, `code` (unik per perumahan), `name`, `sort_order`,
`is_active`, `created_at`. Nama unik per perumahan; maksimal 12 komponen; komponen tidak dihapus,
hanya dinonaktifkan. Setiap perumahan yang sudah ada mendapat satu komponen awal bernama
**"IPL (belum dirinci)"** (`code = 'ipl'`) lewat backfill, yang bisa diganti nama atau dipecah
Bendahara.

**`billing_rates`** (tabel ada): tambah `component_id` (backfill ke komponen "IPL", lalu `not null`);
unique diganti menjadi `(estate_id, component_id, effective_from)`. Riwayat tarif lama utuh.

**`bill_items`**: `id`, `estate_id`, `bill_id`, `component_id`, `name` (salinan nama saat terbit),
`amount bigint check (amount > 0)`; unique `(bill_id, component_id)`. Invarian: jumlah `amount` item =
`bills.amount` untuk tagihan IPL baru. Tagihan lama **tidak** di-backfill; UI menampilkan satu baris
bila tidak ada item.

**`unit_component_exemptions`**: `id`, `estate_id`, `unit_id`, `component_id`, `valid_from` (tanggal 1),
`valid_until` (tanggal 1, inklusif, boleh null = tanpa batas), `reason text not null`, `created_by`,
`created_at`, `revoked_at`, `revoked_by`. Tidak pernah di-DELETE; pencabutan mengisi `revoked_at`.
Dua pengecualian aktif yang tumpang tindih untuk pasangan rumah dan komponen yang sama ditolak oleh RPC.

Semua tabel: `estate_id` wajib, RLS aktif, audit trigger (`private.audit_row()`), uang `bigint`.

## 5. Aturan perhitungan tagihan

Untuk rumah U dan periode P:

1. Ambil komponen `is_active` milik perumahan yang punya tarif dengan `effective_from <= P`
   (tarif terbaru yang berlaku per komponen).
2. Buang komponen yang punya pengecualian aktif untuk U dengan `valid_from <= P` dan
   (`valid_until` null atau `P <= valid_until`) dan `revoked_at` null.
3. `bills.amount` = jumlah sisa komponen. Satu `bill_items` per komponen sisa.
4. Bila tidak ada komponen tersisa, **tidak ada tagihan** untuk rumah itu pada P.
5. `units.is_billable = false` tetap mengecualikan rumah dari seluruh tagihan, seperti sekarang.

Perubahan perilaku fungsi (`create or replace`, tanda tangan sama):
- `generate_monthly_bills(p_estate_id, p_period)`: kontrak lama tetap (idempoten, saldo deposit,
  notifikasi); nominal dan item dihitung per rumah. Pembungkus cron
  (`20261216010300_cron_estate_isolation.sql`) tidak berubah.
- `create_advance_bills(p_unit_id, p_months)`: tarif tetap diambil pada bulan berjalan (perilaku
  sekarang); komponen yang belum punya tarif pada bulan berjalan memakai tarif yang berlaku pada
  periode tagihan itu; pengecualian dievaluasi pada **periode tiap tagihan**.
- Tagihan yang sudah terbit tidak pernah dihitung ulang. Bila perlu memperbaiki tagihan bulan berjalan,
  Bendahara memakai `cancel_bill` lalu menerbitkan ulang (aman karena idempoten).

## 6. RPC dan keamanan

Semua RPC: `security definer`, `search_path = ''`, `estate_id` dari JWT, `aal2`, peran
`bendahara` atau `super_admin` yang *fresh*, kode galat mengikuti RPC yang ada
(`common.forbidden`, `auth.mfa_required`, `finance.insufficient_permission`, `common.invalid_input`).

| RPC | Fungsi |
|---|---|
| `set_billing_rates(p_effective_from, p_items jsonb, p_note)` | Menetapkan tarif **seluruh komponen sekaligus** untuk satu bulan mulai berlaku, secara atomik. `p_items` = daftar `{component_id, amount}`; aturan tanggal sama seperti `set_billing_rate` lama (tanggal 1, bulan berjalan atau setelahnya, nominal > 0). Komponen aktif yang tidak disebut tidak berubah. Menggantikan `set_billing_rate` (tanda tangan lama dihapus; kliennya hanya `api.ts`). |
| `upsert_billing_component(p_id, p_name, p_is_active)` | Tambah atau ubah nama; menonaktifkan berlaku untuk penerbitan berikutnya. Kode komponen tidak bisa diubah. |
| `add_unit_component_exemption(p_unit_id, p_component_ids uuid[], p_valid_from, p_valid_until, p_reason)` | `valid_from` tanggal 1 dan >= bulan berjalan; `valid_until` null atau >= `valid_from`; alasan wajib (min. 5 karakter). Rumah dan komponen harus satu perumahan dengan pemanggil. |
| `get_component_report(p_from date, p_to date)` | Laporan per periode dan komponen: `billed`, `paid`, `outstanding`, `waived` (rupiah, `bigint`), dari `bill_items` tagihan IPL berstatus bukan `cancelled`. `paid` = tagihan berstatus `paid`; `outstanding` = `unpaid`, `pending_verification`, `waiver_pending`; `waived` = `waived`. Tagihan IPL lama tanpa item dikumpulkan di baris "Tanpa rincian" agar total cocok dengan daftar tagihan. `stable`, dibatasi `estate_id` JWT, `aal2`, peran `bendahara`, `super_admin`, `ketua_rw` (peran fresh). Maksimal 24 bulan per panggilan. |
| `revoke_unit_component_exemption(p_id)` | Mengisi `revoked_at` dan `revoked_by`. Tidak mengubah tagihan yang sudah terbit. |

RLS (mengikuti `05-security.md` §4):
- `billing_components`, `billing_rates`: baca oleh semua pengguna perumahan itu; tulis hanya lewat RPC.
- `unit_component_exemptions`: baca hanya Bendahara, Super Admin, Ketua RW (pengurus keuangan);
  warga tidak melihat daftar pengecualian. Tulis hanya lewat RPC.
- `bill_items`: terlihat jika tagihan induknya terlihat (pola `payment_allocations`); tulis hanya sistem.

`05-security.md` §4 diperbarui di PR yang sama. Alasan pengecualian bebas teks tetapi tidak boleh
memuat data identitas (NIK/KK); UI menampilkan petunjuk itu.

## 7. Antarmuka (bahasa Indonesia lewat i18n, HeroUI, ikon dari `@/components/icons`)

- **Tarif IPL** (halaman yang ada, `BillingRatesPage`): satu formulir "Rincian IPL" dengan baris per
  komponen (nama, nominal), tombol "Tambah komponen" dan nonaktifkan, pilihan "Berlaku mulai bulan",
  dan total yang dihitung langsung ("Total IPL penuh: Rp 150.000"). Satu kali simpan menetapkan semua
  komponen untuk bulan itu. Contoh tampilan:

  ```
  Rincian IPL, berlaku mulai Januari 2027
  Iuran Kas        Rp  20.000
  Iuran Security   Rp  95.000
  Iuran Sampah     Rp  35.000   [Nonaktifkan]
  [+ Tambah komponen]
  Total IPL penuh  Rp 150.000
  ```

  Riwayat tarif dikelompokkan per bulan berlaku dengan rincian per komponen. Tombol "Terbitkan
  tagihan bulanan" tidak berubah.
- **Pengecualian Rumah** (halaman baru `/admin/tagihan/pengecualian`, akses Bendahara dan Super Admin
  lewat `ADMIN_ACCESS`): tabel pengecualian aktif dan riwayat (rumah, komponen, periode, alasan,
  pembuat), dialog tambah (pilih rumah, **satu atau beberapa komponen** sekaligus, mulai bulan, sampai
  bulan opsional, alasan; tiap komponen menjadi satu baris pengecualian), dan pratinjau "Tagihan rumah
  ini menjadi Rp 115.000". Tombol Cabut per baris. Bila `valid_from` adalah bulan berjalan dan tagihannya sudah terbit, dialog
  menampilkan peringatan bahwa tagihan itu tidak berubah.
- **Laporan Komponen** (halaman baru `/admin/tagihan/komponen`, akses Super Admin, Bendahara, Ketua RW):
  pilih rentang bulan (default 6 bulan terakhir), tabel per bulan dengan kolom per komponen
  (Ditagih, Lunas, Belum bayar, Dibebaskan) dan baris total, ringkasan di atas tabel. Tautan dari
  halaman Tarif IPL dan Daftar Tagihan.
- **Tagihan warga dan admin**: rincian komponen di bawah nominal bila `bill_items` ada.
- **Kuitansi**: `issue_receipt_for_payment` menambahkan `components` ke setiap item snapshot
  (hanya kuitansi baru; snapshot lama tidak disentuh); `ReceiptPdf` menampilkan sub-baris.
- Teks baru memakai kunci `id.json` (halaman lama sebagian masih teks langsung; tidak dibereskan
  di PR ini).

## 8. Pengujian

- pgTAP baru `supabase/tests/093_…096_billing_component*.test.sql` (satu per migration) (termasuk `get_component_report`: jumlah per komponen, status, baris "Tanpa rincian", batas 24 bulan, peran, isolasi perumahan): RLS tiap tabel baru dan isolasi
  `estate_id` antar-perumahan; peran tanpa hak ditolak; `aal2` wajib; penerbitan dengan dan tanpa
  pengecualian (Rp 150.000 vs Rp 115.000); pengecualian berbatas bulan berhenti sendiri; pencabutan;
  semua komponen dikecualikan melewati rumah; idempoten; bayar di muka per periode; tagihan lama
  tidak berubah; jumlah item = nominal tagihan. Tes 018 dan 023 yang sudah ada tetap hijau.
- Vitest untuk halaman Tarif IPL, halaman Pengecualian, halaman Laporan Komponen, dan rincian tagihan.
- Playwright e2e dan axe untuk halaman baru; `e2e/menu-access.spec.ts` diperluas untuk dua halaman baru.
- `pnpm gen:types`, `pnpm lint && pnpm typecheck && pnpm test`, `supabase test db`.

## 9. Dokumen yang diperbarui di PR yang sama

`README.md` (D45, mengubah D04: tarif dasar sama rata, dengan pengecualian komponen per rumah),
`01-prd.md` (BR12.1 diubah; BR12.11 baru), `04-database-schema.md`, `05-security.md` §4,
`07-api-backend.md`, `CHANGELOG-DOCS.md`, dan `docs/panduan-*.pdf` bila halaman Tarif IPL berubah
terlihat di panduan.

## 10. Peluncuran

Migration menjaga hasil lama: tiap perumahan mulai dengan satu komponen "IPL (belum dirinci)" bernilai
tarif sekarang, tagihan bulan depan identik dengan sebelumnya. Untuk memecah Rp 150.000 menjadi
Kas Rp 20.000 + Security Rp 95.000 + Sampah Rp 35.000, Bendahara mengganti nama komponen awal
(mis. menjadi "Iuran Security"), menambah dua komponen lain, lalu menyimpan semua nominal untuk bulan
yang sama dalam satu formulir. Migration dijalankan lewat CI saja (AGENTS.md).

## 11. Keputusan saya sebagai perancang (mohon dikoreksi)

- Komponen yang dinonaktifkan hanya memengaruhi penerbitan berikutnya.
- Batas 12 komponen per perumahan, nama unik, komponen tidak dihapus.
- Tarif bayar di muka tetap tarif bulan berjalan (perilaku sekarang); hanya pengecualian yang per periode.
- Tagihan bernilai Rp 0 tidak diterbitkan.
- Pengecualian tidak boleh berlaku surut (mulai bulan berjalan atau setelahnya).
- Laporan per komponen dimasukkan ke fase ini atas permintaan pengurus; dihitung dari tagihan, bukan buku kas.
