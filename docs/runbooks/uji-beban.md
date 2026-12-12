# Runbook — Uji Beban Ringan (T4.10)

> Tujuan: membuktikan NFR-02 (`docs/01-prd.md`: query daftar ≤ 100 ms p95 pada data 5 tahun, ±30.000 tagihan, ±100.000 log tamu) dan mengukur tiga beban kerja yang paling berat: kirim 2.500 notifikasi, terbitkan 500 tagihan, dan buka dasbor kepatuhan dengan riwayat 5 tahun.

## Cara menjalankan

```sh
node scripts/load-test.mjs          # tabel markdown
node scripts/load-test.mjs --json   # keluaran mesin
```

- Hanya untuk database **lokal**. Skrip menolak host selain `localhost/127.0.0.1` atau kontainer yang bukan `supabase_db_*`. Kontainer lain dipilih lewat `LOAD_TEST_DB_CONTAINER`; `psql` lokal lewat `LOAD_TEST_DATABASE_URL`.
- `scripts/load-test.sql` membuat estate sintetis (`short_code = 'LOADT'`) di dalam **satu transaksi yang selalu di-ROLLBACK**: 5 RT, 20 blok, 500 rumah, 2.500 warga dengan akun, 60 bulan tagihan (30.000), ±26.000 pembayaran + alokasi, dan 100.000 log tamu. Tidak ada yang di-commit. Setelah selesai, pembungkus memeriksa bahwa estate sintetis tidak tersisa dan keluar dengan status 1 bila tersisa atau bila ada p95 > 100 ms.
- Aman dijalankan bersamaan dengan pekerjaan lain: hanya mengunci baris miliknya sendiri (`lock_timeout` 10 detik). Statistik tabel di-`ANALYZE` di dalam transaksi supaya rencana query mirip kondisi produksi yang sudah dianalisis autovacuum.
- Lama eksekusi sekitar 6 detik.

## Skenario

| Kode | Yang diukur | Jalur kode asli |
|---|---|---|
| `bills_500` | Terbitkan tagihan IPL bulan baru untuk 500 rumah, termasuk 2.500 notifikasi "tagihan terbit" | `public.generate_monthly_bills` (jalur cron, tanpa JWT) → `apply_unit_credits`, `get_unit_bill_recipients`, `notify_users` |
| `fanout_2500` | Pengumuman audiens "semua" ke 2.501 pengguna | `resolve_announcement_user_ids` + `notify_users` (jalur `publish_due_announcements`) |
| `dashboard_5y` | `get_compliance_dashboard` dengan 5 tahun tagihan, sebagai bendahara aal2 melalui RLS | RPC dasbor kepatuhan (periode sekarang dan 3 tahun lalu) |
| `lists_nfr02` | Daftar berpaginasi (20 baris) seperti yang dipakai aplikasi: tagihan rumah sendiri, tagihan terbuka bendahara, tagihan per periode, notifikasi, riwayat tamu (estate dan per rumah) | Query langsung lewat RLS `authenticated`; 30 kali + 1 kali pemanasan, p50/p95/maks |

## Hasil (database lokal, 12 Des 2026)

Mesin: Apple Silicon, Postgres 17 di Docker (Supabase CLI), tanpa tuning, bersamaan dengan pekerjaan pengembangan lain di database yang sama. Angka dalam milidetik (ms). Rentang menunjukkan hasil dari beberapa kali jalan; waktu penerbitan tagihan bervariasi paling besar ketika database sedang dipakai pekerjaan lain.

| Beban | Hasil | Catatan |
|---|---|---|
| 500 tagihan + 2.500 notifikasi tagihan | **158–346 ms** total | 0,3–0,7 ms per tagihan. Loop per tagihan, tetapi cepat karena satu `insert … select` untuk tagihan. |
| Fan-out 2.501 notifikasi (pengumuman) | **43–45 ms** insert, 2 ms resolve audiens | ±17 µs per baris. Pengiriman FCM (batch 500 token) tidak diukur: belum ada integrasi FCM. |
| Dasbor kepatuhan, data 5 tahun | **p50 15–20 ms, p95 19–27 ms** | Sebelum perbaikan indeks/kueri: p50 45–48 ms, p95 51–61 ms (lihat di bawah). |
| Daftar tagihan rumah sendiri | p95 0,18 ms | `bills_unit_status_idx` / `bills_ipl_unit_period_uidx` |
| Daftar tagihan terbuka bendahara | p95 0,18 ms | `bills_estate_open_due_idx` |
| Tagihan per periode + status | p95 0,41 ms | `bills_estate_period_status_idx` |
| Notifikasi pengguna | p95 0,05 ms | `notifications_user_created_idx` |
| Riwayat tamu (estate / per rumah), 100.000 baris | p95 0,34 / 0,30 ms | `visitor_logs_estate_time_idx`, `visitor_logs_unit_time_idx` |

**Kesimpulan NFR-02:** terpenuhi dengan selisih besar. Semua p95 daftar < 1 ms di server, dasbor ≈ 20 ms (batas 100 ms). Angka ini hanya waktu eksekusi di database; latensi jaringan, PostgREST, dan pooler Supabase Pro bertambah di atasnya. Instans Supabase kecil lebih lambat dari laptop; ulangi uji ini di proyek uji (bukan produksi): pembungkus sengaja menolak host jarak jauh, jadi jalankan `scripts/load-test.sql` langsung dengan `psql` ke proyek uji itu. Berkas SQL berakhir dengan `rollback`.

## Temuan dan perbaikan

1. **Dasbor kepatuhan memindai seluruh riwayat tagihan.** Tren 12 bulan dan peta panas 6 bulan menggabungkan `generate_series` dengan view `v_unit_ipl_status` lewat `period = m::date`. Planner tidak dapat meneruskan syarat itu ke dalam view beragregat, sehingga setiap pemanggilan menjumlahkan semua 30.000 tagihan (`Seq Scan on bills`, 38 ms hanya untuk tren). Biaya tumbuh linear terhadap umur data. Perbaikan: migrasi `20261213030200_compliance_dashboard_window.sql` menambah batas `period between <awal jendela> and <periode>` pada kedua join, sehingga memakai `bills_estate_period_status_idx`. Hasil: p50 45 → 15 ms, tidak lagi bergantung pada lama riwayat. Tidak ada indeks baru yang diperlukan; semua indeks daftar yang ada sudah dipakai.
2. Tidak ada indeks yang hilang untuk daftar yang diukur. Rencana EXPLAIN memakai index scan untuk semua daftar pada data 5 tahun.
3. Aturan "daftar berpaginasi (default 20, maks 100)" tetap ditegakkan di sisi aplikasi; skrip hanya mengukur halaman pertama (kasus terburuk untuk cursor pagination ada di halaman dalam, yang memakai indeks yang sama).

## Batas uji ini

- Satu pengguna pada satu waktu; tidak menguji konkurensi tinggi, kunci, atau antrean `pg_net`/FCM.
- Trigger `audit` tetap aktif saat menerbitkan tagihan (inilah biaya nyata); data riwayat dimasukkan dengan trigger yang sama.
- Tidak mengukur Edge Functions, Realtime, Storage, atau waktu render di klien (NFR-01 diuji terpisah).
- Waktu fan-out FCM nyata menunggu integrasi `send-push` (T2.03 bagian native/FCM).
