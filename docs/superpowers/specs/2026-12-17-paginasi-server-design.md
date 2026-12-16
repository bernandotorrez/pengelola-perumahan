# Paginasi Sisi Server dan "Muat Lebih Banyak" Notifikasi — Desain

Tanggal: 2026-12-17 · Status: menunggu persetujuan pengurus · Keputusan baru: D47

## 1. Maksud dan alasan

Halaman notifikasi mengambil 100 baris sekaligus. Beberapa daftar master data dan transaksi memuat seluruh
isinya di browser lalu menyaring dan menghitung di sana: Daftar rumah (±500 baris dalam satu tabel), Daftar
warga (semua penghuni), Daftar tagihan (sampai 300), Transaksi kas (sampai 200), Aset, dan Vendor. Di HP ini
berat dan, begitu data melewati batas baris server (`max_rows` 1000), daftar diam-diam terpotong.

Tujuan: setiap daftar hanya mengambil satu halaman dari server (10 baris bawaan, ukuran dapat diubah),
dengan pencarian, penyaring, dan ringkasan angka dihitung di server. Notifikasi memakai "Muat lebih banyak"
(5 per muatan).

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- Notifikasi: 5 per muatan, tombol "Muat lebih banyak", terpisah untuk tab Semua dan Belum dibaca.
- Enam daftar dengan paginasi sisi server: **Daftar rumah, Daftar warga, Daftar tagihan, Transaksi kas,
  Aset (admin), Vendor**. Komponen bersama: nomor halaman, sebelumnya/berikutnya, "Menampilkan 11–20 dari 480",
  pilihan 10, 25, 50, 100 per halaman (bawaan 10).
- Pencarian dan penyaring yang sudah ada tetap bekerja, kini di server, dan mengembalikan ke halaman 1.
- Angka ringkasan (kartu statistik) tetap benar untuk seluruh data yang cocok dengan penyaring, bukan hanya
  halaman yang tampil.
- Ekspor Excel daftar warga tetap mengekspor semua baris hasil penyaring.

**Bukan-tujuan**
- Daftar kecil (Kas & Rekening, Tipe Iuran, Tarif IPL, Komponen, Pengecualian, riwayat tarif, laporan komponen).
- Daftar yang sudah punya "muat lebih banyak" (Audit, Laporan warga, Riwayat tamu, Direktori UMKM).
- Menyimpan halaman di alamat URL (state halaman tetap di komponen).
- Pengurutan oleh pengguna per kolom (urutan tetap seperti sekarang).
- Mengubah aturan akses: semua kueri tetap lewat RLS peran pemanggil.

**Anti-tujuan:** angka statistik yang menyusut menjadi "hanya halaman ini"; daftar yang melompat atau menggandakan
baris saat data berubah; ekspor yang terpotong diam-diam; halaman kosong setelah penyaring diubah.

## 3. Pendekatan yang dipertimbangkan

1. **Paginasi sisi server dengan kueri `range` + hitungan tepat, dan RPC `security invoker` hanya bila pencarian
   butuh gabungan (dipilih).** Mengikuti jawaban pengurus (sisi server).
2. Paginasi sisi klien. Ditolak pengurus.
3. `useInfiniteQuery` untuk semua daftar. Ditolak: nomor halaman dan ukuran halaman diminta untuk daftar tabel.
4. Kursor (keyset) untuk daftar tabel. Ditolak: nomor halaman butuh offset; keyset hanya dipakai di notifikasi
   karena itu "muat lebih banyak" dan baris baru masuk dari atas.

## 4. Kontrak bersama

- `src/lib/pagination.ts`: `PAGE_SIZES = [10, 25, 50, 100]`, `DEFAULT_PAGE_SIZE = 10`,
  `pageRange(page, pageSize) → { from, to }` (halaman mulai dari 1), `interface Paged<T> { rows: T[]; total: number }`,
  `totalPages(total, pageSize)`.
- `src/components/common/usePageState.ts`: `usePageState(resetKey)` mengembalikan `{ page, pageSize, setPage, setPageSize }`;
  `page` kembali ke 1 saat `resetKey` (JSON penyaring) atau `pageSize` berubah; `page` dijepit ke halaman terakhir
  bila data menyusut.
- `src/components/common/PaginationBar.tsx`: props `{ page, pageSize, total, onPageChange, onPageSizeChange, loading? }`;
  nomor halaman dengan elipsis, tombol berlabel (bukan hanya ikon), `aria-current="page"`, ringkasan "Menampilkan a–b
  dari n" di `aria-live="polite"`, pilihan ukuran halaman berlabel. Memakai ikon dari `@/components/icons`.
- Kueri daftar memakai `placeholderData: keepPreviousData` agar tabel tidak berkedip saat berpindah halaman, dan
  kunci kueri memuat halaman, ukuran, dan penyaring.
- Pencarian di server memakai `ilike` dengan teks yang dibersihkan (karakter khusus pola `%`, `_`, `\` di-escape);
  masukan diberi jeda 300 ms (debounce) sebelum meminta ke server.
- Hitungan memakai `count: 'exact'` bersama `range` (satu permintaan). Ringkasan angka memakai kueri hitung
  (`head: true`) atau RPC ringkasan bila butuh jumlah uang.

## 5. Notifikasi

`listNotifications(unreadOnly, cursor)` mengembalikan `{ rows, next }`: 5 baris urut `created_at desc, id desc`;
`next` = `{ created_at, id }` baris terakhir bila ada 5 baris (ambil 6 untuk tahu masih ada). Halaman berikut:
`created_at < c OR (created_at = c AND id < i)`. `useNotificationsList(unreadOnly)` memakai `useInfiniteQuery`;
`NOTIFICATION_KEYS.list` tetap sehingga realtime dan tandai-dibaca yang sudah ada memuat ulang daftar terbuka.
Tombol "Muat lebih banyak" muncul bila masih ada halaman berikut dan menunjukkan status memuat. Hitungan "belum
dibaca" (lencana) tidak berubah.

## 6. Enam daftar

| Daftar | Pengambilan data | Penyaring server | Ringkasan |
|---|---|---|---|
| Daftar rumah (Struktur & Rumah) | `units` + `range`, urut label | RT; cari nomor/label rumah | total rumah dan rumah ditagih lewat dua hitungan `head` (tetap benar saat RT disaring: tidak, kartu menunjukkan seluruh perumahan) |
| Daftar warga | RPC `list_resident_directory(p_rt_id, p_status, p_search, p_limit, p_offset)` `security invoker`, mengembalikan baris + `total_count` | RT, status KK, cari nama atau rumah | RPC `get_resident_directory_summary()` `security invoker`: jiwa, KK, terverifikasi, menunggu |
| Daftar tagihan (admin) | `bills` + `units!inner`, `rts!inner`, `range` | status, bulan, cari rumah (`units.label`) | RPC `get_bill_summary(p_period, p_status)` `security invoker`: total, lunas, nominal belum dibayar, menunggu |
| Transaksi kas | `cash_transactions` + `range` | rekening, status | RPC `get_cash_tx_summary(p_account, p_status)` `security invoker`: masuk, keluar, menunggu persetujuan (aturan sama dengan kartu sekarang) |
| Aset (admin) | `assets` + `range`, urut nama | — | hitungan `head`: total, aktif (dan kartu lain yang ada) |
| Vendor | `vendors` + `range`, urut nama | cari nama/kontak, status | hitungan `head` per status |

Aturan hitung kartu mengikuti definisi di halaman sekarang; pelaksana membaca halamannya dan memindahkan definisi
persis ke RPC/hitungan. Ekspor Excel daftar warga memanggil RPC yang sama berulang (500 baris per panggilan,
maksimal 20 panggilan) dengan penyaring yang sedang aktif, dan memberi tahu bila hasil terpotong.

## 7. Keamanan dan keuangan

- RPC baru `language sql stable security invoker` dengan `set search_path = ''`: RLS peran pemanggil tetap berlaku,
  tidak ada hak baru. Tetap `revoke execute ... from public, anon` dan `grant execute ... to authenticated`.
- `estate_id` tidak pernah diterima dari klien; RLS yang menyaring perumahan.
- Data keuangan tidak diubah; hanya dibaca. Nominal tetap `bigint`.
- NIK/No. KK tidak ikut (direktori warga tidak memuatnya).

## 8. Pengujian

- pgTAP: tiap RPC (baris dan total sesuai penyaring dan pencarian, urutan stabil lintas halaman, tidak ada baris
  ganda/hilang antar halaman, ringkasan = jumlah penyaring yang sama, RLS: peran tanpa hak mendapat nol baris,
  isolasi perumahan, karakter `%` `_` pada pencarian diperlakukan harfiah).
- Vitest: `pageRange`, `usePageState` (reset saat penyaring, jepit halaman), `PaginationBar` (ringkasan, ukuran
  halaman, tombol nonaktif di ujung, aksesibilitas), setiap halaman (memanggil API dengan halaman dan ukuran yang
  benar, pindah halaman, ubah ukuran, penyaring kembali ke halaman 1, kartu ringkasan dari server), notifikasi
  (5 per muatan, tombol hilang di akhir, tab terpisah).
- e2e/axe untuk halaman terpengaruh ikut daftar rute yang ada (tidak dapat dijalankan di sandbox ini).

## 9. Dokumen yang diperbarui

`README.md` (D47), `03-design-system.md` (pola paginasi dan "muat lebih banyak"), `07-api-backend.md` (RPC baru),
`CHANGELOG-DOCS.md`.

## 10. Keputusan saya sebagai perancang (mohon dikoreksi)

- Bawaan 10 per halaman; pilihan 10, 25, 50, 100.
- Notifikasi tetap 5 per muatan dan tidak punya pilihan ukuran.
- Halaman tidak disimpan di URL.
- Pencarian diberi jeda 300 ms.
- Kartu statistik menunjukkan angka seluruh data yang cocok dengan penyaring (kecuali Daftar rumah: seluruh perumahan).
- Ekspor warga dibatasi 10.000 baris (20 × 500) dan memberi tahu bila terpotong.
- Daftar tagihan dan transaksi kas tidak lagi dibatasi 300/200 baris: seluruh riwayat dapat ditelusuri per halaman.
