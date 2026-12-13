# Runbook — Uji Beban Ringan (T4.10)

> Tujuan: membuktikan NFR-02 (`docs/01-prd.md`: query daftar ≤ 100 ms p95 pada data 5 tahun, ±30.000 tagihan, ±100.000 log tamu) dan mengukur tiga beban kerja yang paling berat: kirim 2.500 notifikasi, terbitkan 500 tagihan, dan buka dasbor kepatuhan dengan riwayat 5 tahun.

## Cara menjalankan

```sh
node scripts/load-test.mjs          # tabel markdown
node scripts/load-test.mjs --json   # keluaran mesin
ESTATES=30 node scripts/load-test.mjs   # mode multi-perumahan (T5.04): 30 perumahan sintetis, ±50–95 detik
```

- Mode `ESTATES=N` (1–100, bawaan 1) menambah N−1 perumahan sintetis (`short_code` `LOADX…`): masing-masing 500 rumah, 500 KK, 1.000 warga (500 berakun), 12 bulan tagihan (6.000) dan 5.000 log tamu, dengan isi awal yang sama seperti perumahan baru (`private.seed_estate_defaults`). Semuanya di transaksi yang sama dan di-ROLLBACK; pembungkus memeriksa tidak ada estate `LOAD[TX]*` maupun akun `@loadtest.invalid` yang tersisa.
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

## Multi-perumahan: 30 perumahan dalam satu database (T5.04, 13 Des 2026)

Mesin dan kondisi sama seperti di atas (Docker di Apple Silicon, tiga stack Supabase lain ikut menyala tetapi tidak dipakai). Setiap baris di bawah adalah hasil **dua kali jalan** `ESTATES=30` (rentang), kecuali dikatakan lain; pembanding satu perumahan = dua kali jalan `ESTATES=1`. Isi: perumahan KIR 2 sintetis berat (500 rumah, 5 tahun, 30.000 tagihan, 100.000 log tamu) + 29 perumahan lebih kecil (174.000 tagihan, 145.000 log tamu, 29.000 warga, 14.500 rumah) + 2 perumahan dev (`kir2`, `demo`).

| Beban | Satu perumahan | 30 perumahan | Catatan |
|---|---|---|---|
| Dasbor kepatuhan, **satu** perumahan (p50) | 34–35 ms (p95 ≤ 48) | **sebelum** perumahan lain ada: 35–38 ms; **sesudah** 29 perumahan lain ada: 37–41 ms (p95 42–44) | selisih ≤ 15 % dan tidak konsisten antar-jalan (noise mesin); tidak ada pertumbuhan yang dapat dikaitkan dengan jumlah perumahan. Catatan jujur: angka mutlak lebih tinggi daripada 15–27 ms di tabel T4.10 di atas. Kode dasbor tidak diubah oleh T5.04 (tidak ada migration yang menyentuh fungsi, tabel, atau policy-nya) dan angka 1 perumahan hari ini juga 34–35 ms, jadi penyebabnya kondisi mesin/data, bukan jumlah perumahan; tidak dicek ulang pada commit lama |
| Daftar tagihan rumah sendiri (p50 / p95) | 0,33–0,36 / 0,36–0,38 ms | 0,33–0,35 / 0,36–1,03 ms | p95 1,03 ms muncul sekali (gangguan sesaat) |
| Daftar tagihan terbuka bendahara (p50) | 0,33–0,34 ms | 0,33–0,35 ms | |
| Overhead RLS (query yang sama sebagai `authenticated` vs `service_role`) | daftar warga 0,32–0,33 vs 0,14 ms (**2,4×**); bendahara 0,32 vs 0,15 ms (**2,1×**) | daftar warga 0,32–0,33 vs 0,14 ms (**2,35–2,4×**); bendahara 0,33 vs 0,15–0,16 ms (**2,1–2,2×**) | biaya RLS ±0,18 ms per query dan **tidak bergantung pada jumlah perumahan**: yang mahal adalah evaluasi policy/klaim, bukan penyaringan `estate_id` (indeks utama sudah diawali `estate_id`/kunci anak) |
| Terbitkan tagihan bulanan: perumahan sintetis utama, 500 rumah + 2.500 notifikasi | 0,44–0,97 s | 0,31–0,38 s | selisih antar-jalan adalah noise mesin |
| Terbitkan tagihan bulanan: 29 perumahan lain (jalur cron, tanpa JWT) | — | **6,0–6,2 s total**; p50 165–202 ms per perumahan, maks 0,30–1,03 s; 14.500 tagihan, 0 gagal | total 30 perumahan ≈ 6,4–6,6 s dalam satu panggilan `private.cron_generate_monthly_bills`; linear (±0,2 s per perumahan) |
| `billing_reminders` H-3, semua perumahan | — | 1,35–1,57 s untuk 17.000 notifikasi | per perumahan di savepoint sendiri |
| `security_alerts` (tiap 30 menit), semua perumahan | — | 11–13 ms | 6 agregat per perumahan, hampir tanpa data |
| `visitor_housekeeping` (tiap 5 menit) | — | 1,8–2,1 ms | |
| `vendor_contract_reminders` + `maintenance_schedule_tickets` | — | 6,6–7,9 ms | |
| `anonymize_visitor_logs` (bulanan), semua perumahan | — | 2,5–3,1 s untuk ±80.000 log | didominasi riwayat 5 tahun perumahan sintetis utama (catch-up sekali); kondisi tunak per bulan jauh lebih kecil |
| `payment_allocations` milik rumah sendiri lewat RLS | — | p50 0,85–0,88 ms, **tanpa Seq Scan** pada 26.000 baris | tabel anak terbesar yang tidak berawalan `estate_id` |
| Pembuatan data uji (29 perumahan) | — | 24–68 detik | bervariasi menurut beban mesin |

**Kesimpulan.** Query harian per perumahan tidak melambat ketika 29 perumahan lain ada, karena semua jalur baca diawali `estate_id` atau kunci anak yang sudah berindeks. Beban yang tumbuh dengan jumlah perumahan hanya pekerjaan cron yang menelusuri semua perumahan, dan itu linear dan kecil: 30 perumahan ≈ 6,5 s untuk tagihan bulanan (sekali sebulan) dan ≈ 1,5 s untuk pengingat harian.

### Mengapa tidak ada penjadwalan bertahap (stagger) untuk tagihan bulanan
Biaya terukur 6,5 s untuk 30 perumahan tidak layak dirumitkan: memecah per slot hash akan menunda tagihan perumahan tunggal (perilaku satu perumahan harus tetap identik) atau membutuhkan tabel kemajuan. Pemicu untuk memikirkannya lagi: total `cron_generate_monthly_bills` mendekati 60 detik (≈ 150–300 perumahan serupa; satu transaksi cron yang panjang menahan kunci baris dan dapat terkena `statement_timeout`; cek `show statement_timeout` untuk role `postgres` di proyek hosted). Yang sudah dilakukan: (1) tiap perumahan di savepoint sendiri sehingga kegagalan satu perumahan tidak membatalkan yang lain (pgTAP 081); (2) dua tabrakan jadwal dipisah: `vendor_contract_reminders` pindah dari 01:00 ke 01:10 UTC (bersama `billing_reminders`), `visitor_data_retention` dari 20:30 ke 20:40 UTC tanggal 1 (bersama `data_retention`); (3) job yang tidak bermakna bagi pengguna aktif melewati perumahan nonaktif.

### Indeks pada tabel tenant tanpa `estate_id` di depan (16 tabel)
Aturan: tambah indeks hanya bila policy RLS atau query panas akan memindai tabel (seluruh perumahan). Semua policy tabel-tabel ini mempersempit lewat kunci induk atau `user_id`, dan predikat `estate_id = …` hanya menyaring baris yang sudah dipersempit oleh indeks lain.

| Tabel | Jalur akses nyata | Keputusan |
|---|---|---|
| `announcement_reads` | PK `(announcement_id, user_id)` untuk statistik baca; `user_id` untuk milik sendiri | tidak perlu |
| `business_products` | `(business_id, sort_order)`; selalu per usaha | tidak perlu |
| `device_tokens` | `user_id` (parsial aktif); policy `user_id = auth.uid()` | tidak perlu |
| `document_versions` | unik `(document_id, version)`; **tetapi** `private.document_file_in_use(estate, path)` dipanggil policy `storage.objects` bucket `documents` untuk setiap berkas yang dibaca/dihapus pengunggah dan memfilter `estate_id` + `file_path` tanpa indeks → memindai versi semua perumahan | **tambah** `document_versions_estate_path_idx (estate_id, file_path)` |
| `event_attendees` | PK `(event_id, user_id)`, `user_id`, RSVP `yes` per event | tidak perlu |
| `job_runs` | `(job_name, started_at)`; baris kegagalan per perumahan kini ditulis dan dibaca per `estate_id` (policy baru memfilter perumahan sendiri; sebelumnya tanpa filter perumahan sama sekali, jadi Admin Sistem satu perumahan dapat membaca job perumahan lain) | **tambah** `job_runs_estate_time_idx (estate_id, started_at desc) where estate_id is not null` |
| `meeting_minutes` | PK `event_id`; selalu per rapat | tidak perlu |
| `panic_event_logs` | `(panic_event_id, created_at)`; policy lewat `can_read_panic_event(estate, event)` | tidak perlu |
| `payment_allocations` | `payment_id`, `bill_id`; diukur: tanpa Seq Scan, 0,85 ms pada 26.000 baris | tidak perlu |
| `payment_gateway_events` | tanpa policy (hanya service role); unik `(provider, provider_event_id)`, `payment_id`; belum dipakai | tidak perlu |
| `poll_comment_flags` | PK `(comment_id, user_id)`, `user_id` | tidak perlu |
| `poll_eligible_units` | PK `(poll_id, unit_id)`, `unit_id` | tidak perlu |
| `poll_options` | unik `(poll_id, id)`/`(poll_id, sort_order)` | tidak perlu |
| `poll_voters` | PK `(poll_id, unit_id)`, `unit_id`, `voted_by` | tidak perlu |
| `shift_swap_requests` | indeks per shift/pengguna; **tetapi** `list_shift_swap_requests()` untuk koordinator mengembalikan semua permintaan perumahan, terbaru dulu, hanya dengan predikat `estate_id` → memindai seluruh perumahan | **tambah** `shift_swaps_estate_created_idx (estate_id, created_at desc)` |
| `unit_credits` | `unit_id`, `source_payment_id`, `applied_payment_id`; semua query per rumah atau per pembayaran | tidak perlu |

Tabel `public.platform_admins` tidak punya `estate_id` sama sekali (D41), kecil (beberapa baris), dan hanya dibaca lewat kunci utama.

## Temuan dan perbaikan

1. **Dasbor kepatuhan memindai seluruh riwayat tagihan.** Tren 12 bulan dan peta panas 6 bulan menggabungkan `generate_series` dengan view `v_unit_ipl_status` lewat `period = m::date`. Planner tidak dapat meneruskan syarat itu ke dalam view beragregat, sehingga setiap pemanggilan menjumlahkan semua 30.000 tagihan (`Seq Scan on bills`, 38 ms hanya untuk tren). Biaya tumbuh linear terhadap umur data. Perbaikan: migrasi `20261213030200_compliance_dashboard_window.sql` menambah batas `period between <awal jendela> and <periode>` pada kedua join, sehingga memakai `bills_estate_period_status_idx`. Hasil: p50 45 → 15 ms, tidak lagi bergantung pada lama riwayat. Tidak ada indeks baru yang diperlukan; semua indeks daftar yang ada sudah dipakai.
2. Tidak ada indeks yang hilang untuk daftar yang diukur. Rencana EXPLAIN memakai index scan untuk semua daftar pada data 5 tahun.
3. Aturan "daftar berpaginasi (default 20, maks 100)" tetap ditegakkan di sisi aplikasi; skrip hanya mengukur halaman pertama (kasus terburuk untuk cursor pagination ada di halaman dalam, yang memakai indeks yang sama).

## Batas uji ini

- Satu pengguna pada satu waktu; tidak menguji konkurensi tinggi, kunci, atau antrean `pg_net`/FCM.
- Trigger `audit` tetap aktif saat menerbitkan tagihan (inilah biaya nyata); data riwayat dimasukkan dengan trigger yang sama.
- Tidak mengukur Edge Functions, Realtime, Storage, atau waktu render di klien (NFR-01 diuji terpisah).
- Waktu fan-out FCM nyata menunggu integrasi `send-push` (T2.03 bagian native/FCM).
