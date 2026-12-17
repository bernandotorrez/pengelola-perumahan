# SatuPagar — Dokumen Perencanaan

> **Nama aplikasi:** *SatuPagar* — "Satu pagar, satu kebersamaan." (sebelumnya nama kerja *Warga KIR*, lihat D35). Nama disimpan di konstanta `APP_NAME` (`src/lib/brand.ts`) dan i18n `app.name`; nama perumahan di `estates.name`. Jangan di-hardcode di komponen.
> **Klien pertama:** Perumahan KIR 2 (±500 rumah, dibagi per **RT** lalu **Blok**).
> **Tanggal dokumen:** 2026-12-10 · **Status:** Draft v1 — menunggu persetujuan pengurus.

Set dokumen ini adalah **sumber kebenaran tunggal (single source of truth)** untuk membangun aplikasi. Dokumen ditulis supaya AI Agent (atau developer) bisa langsung merencanakan dan membangun **tanpa bertanya balik** ke pengurus.

---

## 1. Daftar Dokumen

| # | File | Isi | Dibaca saat |
|---|------|-----|-------------|
| 0 | `README.md` (ini) | Ringkasan, aturan untuk AI Agent, glosarium, log keputusan | Selalu, pertama kali |
| 1 | [`01-prd.md`](01-prd.md) | Product Requirements: tujuan, peran, 20 fitur, user story, acceptance criteria, NFR | Sebelum mengerjakan fitur apa pun |
| 2 | [`02-arsitektur.md`](02-arsitektur.md) | Stack, struktur folder, pendekatan yang dipilih + alternatif, konvensi kode, testing, deployment | Fase 0 & saat menambah modul |
| 3 | [`03-design-system.md`](03-design-system.md) | Warna (sudah diverifikasi kontras), tipografi, spacing, komponen, pola layar, aturan WCAG 2.2 AA, sketsa layar | Setiap membuat UI |
| 4 | [`04-database-schema.md`](04-database-schema.md) | Skema Postgres/Supabase lengkap: enum, tabel, constraint, indeks, view, trigger | Setiap menyentuh data |
| 5 | [`05-security.md`](05-security.md) | Model ancaman, RBAC, RLS per tabel, enkripsi NIK, storage policy, UU PDP, audit | Setiap menyentuh data/akses |
| 6 | [`06-alur-sistem.md`](06-alur-sistem.md) | Diagram alur (Mermaid) per fitur + state machine status | Saat mengerjakan fitur terkait |
| 7 | [`07-api-backend.md`](07-api-backend.md) | RPC (Postgres functions), Edge Functions, cron job, notifikasi push, kontrak data | Saat mengerjakan logika server |
| 8 | [`08-roadmap-tasks.md`](08-roadmap-tasks.md) | Fase 0–5, daftar tugas ber-ID, dependensi, Definition of Done | Saat merencanakan/mengambil tugas |
| — | [`superpowers/plans/`](superpowers/plans/) | Rencana implementasi rinci per fase (saat ini: Fase 0) | Saat mengeksekusi fase |
| — | [`runbooks/`](runbooks/) | Prosedur operasional: [setup lingkungan](runbooks/setup-lingkungan.md), [insiden data](runbooks/insiden-data.md), [backup & restore](runbooks/restore-backup.md), [rotasi kunci](runbooks/rotasi-kunci.md), [serah terima pengurus](runbooks/serah-terima-pengurus.md) | Operasional & go-live |
| — | [`legal/`](legal/) | Draf [Kebijakan Privasi](legal/kebijakan-privasi.md) & [Syarat Penggunaan](legal/syarat-penggunaan.md) (perlu ditinjau pengurus) | T1.30, layar daftar |
| — | [`CHANGELOG-DOCS.md`](CHANGELOG-DOCS.md) | Riwayat perubahan dokumen | Setiap mengubah dokumen |
| — | [`../AGENTS.md`](../AGENTS.md) | Ringkasan aturan untuk AI Agent di root repo | Otomatis dibaca agent |

---

## 2. Ringkasan Produk (1 menit)

Aplikasi web + APK Android untuk administrasi digital perumahan, menggantikan grup WhatsApp, Excel bendahara, dan buku tamu kertas.

- **Warga**: lihat & bayar IPL (transfer + unggah bukti), data keluarga, panic button, daftarkan tamu (QR), lapor masalah, pinjam aset, voting, lihat pengumuman & kegiatan, direktori UMKM, CCTV publik.
- **Pengurus** (Ketua RW, Ketua RT, Bendahara, Sekretaris, Koordinator Security): verifikasi warga, verifikasi pembayaran, kas & laporan, dasbor kepatuhan, pengumuman, rapat, dokumen, vendor, maintenance.
- **Security**: terima alarm panic (APK, alarm layar penuh), scan QR tamu, catat tamu manual, absensi shift.

**Stack:** React 19 + Vite + TypeScript + TanStack Router/Query/Table/Form + Tailwind v4 + HeroUI v3 (React Aria) + Radix untuk dialog/select · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions, pg_cron, Vault) · Capacitor (APK Android) · Firebase Cloud Messaging (push).

---

## 3. Aturan Wajib untuk AI Agent

Baca dan patuhi. Pelanggaran aturan bertanda 🔒 dianggap bug keamanan.

1. **Ikuti dokumen, jangan berimprovisasi pada hal yang sudah diputuskan.** Jika dokumen bertentangan satu sama lain, urutan prioritas: `05-security` > `04-database-schema` > `01-prd` > `07-api-backend` > `06-alur-sistem` > `03-design-system` > `02-arsitektur` > `08-roadmap-tasks`. Catat konflik di `docs/CHANGELOG-DOCS.md` dan perbaiki dokumen yang kalah.
2. 🔒 **Setiap tabel di schema `public` wajib RLS enabled** dengan policy sesuai `05-security.md`. Tidak ada tabel tanpa policy. Setiap migration baru yang membuat tabel wajib disertai test pgTAP RLS.
3. 🔒 **`service_role` key tidak pernah masuk ke kode frontend / bundle / repo.** Hanya di secret Edge Functions.
4. 🔒 **Setiap baris data domain memiliki `estate_id`** (multi-perumahan-ready). Semua query & policy memfilter `estate_id`. Satu-satunya pengecualian tercatat: `platform_admins` (peran platform, bukan data domain; D41) — tabel itu tertutup untuk API dan hanya dibaca lewat RPC.
5. 🔒 **NIK & No. KK tidak pernah disimpan/dikirim/di-log dalam bentuk teks biasa** selain melalui RPC `set_resident_identity` dan `reveal_resident_identity` (lihat `05-security.md` §5).
6. **Uang disimpan sebagai `bigint` rupiah** (tanpa desimal). Tidak boleh `float`/`numeric` dengan desimal untuk nominal.
7. **Waktu disimpan sebagai `timestamptz` (UTC)**, ditampilkan dalam zona `Asia/Jakarta` (diambil dari `estates.timezone`). Tanggal periode tagihan = `date` hari pertama bulan.
8. **Data keuangan tidak pernah di-`DELETE`.** Gunakan status `cancelled`/`void` + alasan. Hal ini juga berlaku untuk kuitansi, pembayaran, dan transaksi kas.
9. **Bahasa UI: Bahasa Indonesia** (baku, ramah, singkat). Kode, nama tabel/kolom, commit message: **bahasa Inggris**. Semua teks UI lewat file i18n `src/locales/id.json` (siap tambah `en` nanti).
10. **Aksesibilitas bukan opsional:** setiap PR UI lolos `axe` (Playwright) tanpa pelanggaran serius/kritis dan memenuhi checklist di `03-design-system.md` §9.
11. **Satu tugas = satu PR kecil** dengan ID tugas dari `08-roadmap-tasks.md` di judul, mis. `[T1.07] Verifikasi pembayaran oleh bendahara`.
12. **Jangan menambah dependensi** di luar daftar `02-arsitektur.md` §3 tanpa mencatat alasan di PR.
13. **Generate tipe Supabase** (`supabase gen types typescript`) setiap kali migration berubah; jangan menulis tipe tabel manual.

---

## 4. Glosarium

| Istilah | Arti | Nama di kode |
|---|---|---|
| Perumahan / Estate | Satu kawasan perumahan (mis. KIR 2) | `estates` |
| RW | Rukun Warga — tingkat di atas RT; dalam aplikasi = level perumahan | (level `estate`) |
| RT | Rukun Tetangga | `rts` |
| Blok | Kelompok rumah dalam satu RT (mis. Blok C) | `blocks` |
| Rumah / Unit | Satu kavling/rumah (mis. C-12) | `units` |
| KK | Kartu Keluarga — satu keluarga yang tinggal di unit | `households` |
| Kepala KK | Anggota KK dengan hubungan `kepala_keluarga` | `residents.relationship = 'kepala_keluarga'` |
| Anggota / Warga | Orang yang tercatat dalam KK | `residents` |
| Akun | Login aplikasi (tidak semua anggota punya akun, mis. anak kecil) | `auth.users` + `profiles` |
| Admin platform | Pengelola seluruh platform (membuat/menonaktifkan perumahan, mengangkat Admin Sistem pertama). Bukan peran perumahan; tidak melihat data warga/keuangan | `platform_admins` |
| Subdomain perumahan | Alamat web satu perumahan: `<slug>.satupagar.web.id` (slug = `estates.slug`) | `estates.slug` |
| Peran kustom | Paket bernama berisi peran sistem yang disusun Admin Sistem untuk perumahannya (D43); penetapannya menghasilkan baris `user_roles` bertag | `estate_roles`, `estate_role_assignments`, `user_roles.source_estate_role_id` |
| Penolakan halaman | Pasangan (peran, path) yang disembunyikan dari menu/rute admin satu perumahan; hanya menyempitkan, bukan perlindungan data (D43) | `estate_page_denies` |
| IPL | Iuran Pengelolaan Lingkungan — iuran bulanan per rumah | `bills.bill_type = 'ipl'` |
| E-IPL | Tagihan & kuitansi IPL digital | `bills`, `payments`, `receipts` |
| Iuran insidental | Iuran sekali waktu (17-an, sumbangan) | `levies` + `bills.bill_type = 'levy'` |
| Kas | Rekening/kas tempat uang dicatat | `cash_accounts` |
| Kepatuhan | Persentase rumah yang lunas | view `v_unit_billing_status` |
| Panic | Sinyal darurat dari warga | `panic_events` |
| Tamu | Pengunjung perumahan | `visitor_passes`, `visitor_logs` |
| Pengurus | Pemegang peran selain `warga`/`security` | `user_roles` |

---

## 5. Log Keputusan

Kolom **Oleh**: *Pengurus* = diputuskan pengguna dalam diskusi · *Claude* = keputusan desain Claude yang **perlu dicek** pengurus (boleh dikoreksi).

| # | Keputusan | Oleh | Alasan |
|---|---|---|---|
| D01 | Aplikasi dibangun sendiri, bukan pakai RT Pintar/SIRUTin/Wargoo | Pengurus | Agar bisa custom sesuai alur KIR 2 |
| D02 | Satu perumahan, tetapi data siap multi-perumahan (`estate_id` di semua tabel) | Pengurus | Murah sekarang, mahal jika dirombak nanti |
| D03 | ±500 rumah, hierarki Perumahan → RT → Blok → Rumah | Pengurus | Struktur KIR 2 |
| D04 | IPL sama rata semua rumah, per bulan (dirinci menjadi komponen dan pengecualian per rumah oleh D45) | Pengurus | Kondisi saat ini |
| D05 | Bayar via transfer + unggah bukti → verifikasi bendahara; payment gateway fase akhir (opsional) | Pengurus | Sesuai alur sekarang |
| D06 | CCTV: tautan ke Hik-Connect dulu; live stream fase akhir | Pengurus | Sudah ada Hikvision; biaya minimal |
| D07 | Panic → security bertugas + Ketua RT + tetangga satu blok | Pengurus | Respons tercepat |
| D08 | Security pakai HP Android → APK wajib untuk security | Pengurus | Alarm andal |
| D09 | Voting: 1 suara per rumah, rahasia, ada kuorum | Pengurus | Musyawarah warga |
| D10 | NIK disimpan terenkripsi, hanya Ketua RT (RT terkait) yang bisa membuka | Pengurus | Kebutuhan surat pengantar |
| D11 | Pendekatan A: satu kode React (Vite SPA) + Capacitor APK | Pengurus | Satu stack, murah dirawat |
| D12 | Tagihan melekat ke **rumah**; pemilik penanggung default, bisa dialihkan ke penyewa | Claude | Rumah tetap, penghuni berganti |
| D13 | Tidak ada denda keterlambatan (pengaturan tersedia, default nonaktif) | Claude | Tidak disebut pengurus |
| D14 | Iuran insidental (17-an, dll.) didukung terpisah dari IPL | Claude | Umum di perumahan |
| D15 | Kamera punya visibilitas `public` (semua warga) / `internal` (security & pengurus) | Claude | Privasi |
| D16 | Pembatalan panic 10 detik: security & Ketua RT **langsung** dapat alarm; tetangga baru dapat setelah 10 detik jika tidak dibatalkan | Claude | Keselamatan didahulukan, tetangga terlindungi dari alarm palsu |
| D17 | Eskalasi panic: 60 detik tanpa respons → semua security + pengurus RW | Claude | Mencegah alarm tak tertangani |
| D18 | Pendaftaran: kode undangan per rumah → kepala KK daftar → Ketua RT verifikasi → kepala KK undang anggota | Claude | Mencegah akun palsu |
| D19 | Hak voting milik **penghuni** (KK aktif), diwakili kepala KK; bisa didelegasikan ke anggota dewasa. Pengaturan bisa diubah ke "pemilik" | Claude | Musyawarah menyangkut penghuni |
| D20 | No. KK diperlakukan sama seperti NIK (terenkripsi, opsional) | Claude | Sensitivitas setara |
| D21 | Login: email + password (+ lupa password). Nomor HP disimpan sebagai kontak. OTP WhatsApp fase 5 | Claude | OTP SMS/WA berbayar & butuh provider |
| D22 | MFA (TOTP) wajib untuk peran pengurus & bendahara; opsional untuk warga | Claude | Melindungi data & uang |
| D23 | Font: Plus Jakarta Sans; warna utama "Hijau Asri" + aksen "Terakota" | Claude | Diminta pengguna untuk dipilihkan |
| D24 | Keuangan **terpusat**: IPL & kas dikelola bendahara tingkat perumahan (boleh lebih dari satu orang berperan bendahara); **tidak ada kas RT** dan tidak ada bendahara ber-cakupan RT | Pengurus | Sesuai alur sekarang: satu bendahara menerima bukti |
| D25 | Penamaan peran tambahan: `koordinator_security` untuk penyusun jadwal security | Claude | Jadwal butuh pemilik |
| D26 | UMKM hanya direktori + tombol WhatsApp, tanpa transaksi | Claude | Menghindari tanggung jawab transaksi |
| D27 | Kerahasiaan voting dijamin terhadap pengurus & admin aplikasi, **tidak mutlak** terhadap pemegang akses superuser database | Claude | Batas teknis yang jujur |
| D28 | Hosting frontend: Cloudflare Pages (alternatif Vercel) | Claude | Gratis, CDN Asia |
| D29 | Akses rumah: penghuni melihat urusan rumah sejak tanggal masuk; pemilik non-penghuni melihat urusan keuangan saja (bukan KK/tamu/panic); pengirim pembayaran tetap melihat pembayaran & kuitansinya setelah pindah. Tunggakan melekat ke rumah | Claude | Privasi penyewa & pemilik, tunggakan tidak "pindah" ke penghuni baru |
| D30 | Hanya security/koordinator yang bisa "Saya menuju lokasi" (menghentikan eskalasi); pengurus/tetangga bisa "Saya juga membantu" | Claude | Alarm harus tetap sampai ke security |
| D31 | Hapus akun = soft delete (ban + anonimisasi), bukan hapus baris auth | Claude | Riwayat keuangan & panic tetap utuh |
| D32 | Kelebihan bayar & kode unik → deposit rumah; pemakaian deposit dicatat sebagai reklasifikasi kas (net 0) | Claude | Saldo kas & laporan IPL sama-sama benar |
| D33 | Staf non-warga (security outsourcing, pengurus yang tidak tinggal di sini) masuk lewat undangan staf dari super_admin | Claude | Tidak punya kode rumah |
| D34 | Data rahasia (ciphertext NIK/KK, rekening vendor) di tabel terpisah, bukan revoke kolom; data yang perlu dibuka ke warga lewat RPC, bukan view | Claude | Hasil review teknis |
| D35 | Nama produk **SatuPagar** (menggantikan nama kerja *Warga KIR*); logo = lima tiang pagar dengan atap rumah, tiang tengah terakota ("satu"); aset di `public/` dibuat ulang dari `scripts/generate-brand-assets.mjs` | Pengurus | Permintaan pengurus: nama lebih mudah diingat dan siap dipakai perumahan lain |
| D36 | Lapisan UI memakai **HeroUI v3** (`@heroui/react` + `@heroui/styles`, berbasis React Aria + Tailwind v4): Card, Alert, Input, TextArea, Skeleton, Chip (StatusBadge) dan kelas/token tombol. Dialog, Select, Tabs, Checkbox, Switch, Tooltip tetap Radix dengan tampilan HeroUI. HeroUI Native (React Native) **tidak** dipakai karena APK memakai Capacitor (D11), tetapi token & komponen web yang sama dipakai di WebView APK | Pengurus | HeroUI aksesibel (React Aria), cocok dengan Tailwind v4, mudah ditema; mengganti seluruh Radix sekaligus berisiko regresi pada ±60 berkas |
| D37 | Ikon = **ikon CSS** (Iconify lewat plugin Tailwind, set Lucide) dibungkus `src/components/icons`; **tanpa emoji** di UI. Daftar ikon dibuat otomatis oleh `scripts/generate-icons.mjs` | Pengurus | Permintaan pengurus; tanpa runtime SVG, ikut warna teks, konsisten di terang/gelap |
| D38 | Urutan kerja: **web dulu**, APK/Capacitor (T2.02, bagian native T2.09/T2.12) menyusul belakangan | Pengurus | Fokus ke versi web |
| D39 | Navigasi = **hanya sidebar kiri** bergaya panel admin (induk → submenu) untuk semua peran; tanpa top nav dan bottom nav. Tombol Darurat pindah ke top bar area warga agar tetap terjangkau dari layar mana pun | Pengurus | Permintaan pengurus: UI dasbor yang seragam dan menu terkelompok (mis. Master Data > Data Warga, Iuran Insidental) |
| D40 | Sidebar hanya menampilkan menu yang boleh dibuka perannya; tabel `ADMIN_ACCESS` di `src/components/layout/navigation.ts` jadi sumber tunggal untuk menu, breadcrumb, dan guard rute (`resolveGuard` mengalihkan ke /403). RLS/RPC tetap penegak utama, menu hanya mengikuti. `e2e/menu-access.spec.ts` menguji ke-6 peran pengurus | Pengurus | Pengguna tidak boleh melihat menu yang berujung "Akses Ditolak" |
| D41 | **Multi-perumahan lewat subdomain, satu proyek Supabase dan satu database.** Setiap perumahan dilayani dari `https://<slug>.satupagar.web.id`; domain apex (`satupagar.web.id`, `www`, `app`) tidak punya tenant dan menjadi tuan rumah konsol platform di `/platform`. Subdomain **bukan batas keamanan**: isolasi tetap `estate_id` di setiap baris + RLS (aturan 4). Peran baru **`platform_admin`** terpisah total dari `super_admin` perumahan: hanya boleh melihat daftar perumahan dengan **jumlah agregat** (rumah, KK aktif), membuat perumahan (isi awal sama dengan `scripts/seed-estate.sql`), mengaktifkan/menonaktifkan, dan mengundang Admin Sistem **pertama**; **tidak pernah** membaca data warga, keuangan, identitas, dokumen, atau baris domain lain (akun platform tanpa `estate_id` di JWT; dibuktikan pgTAP 079). Setiap aksi wajib MFA `aal2` dan tercatat di `audit_logs`. `platform_admins` adalah satu-satunya tabel tanpa `estate_id` (pengecualian aturan 4). Admin platform pertama dibuat pemilik platform lewat `scripts/bootstrap-platform-admin.ts` | Pengurus | Banyak perumahan tanpa menggandakan proyek/biaya dan pemeliharaan; operator platform tidak boleh menjadi celah privasi warga |
| D42 | **Perumahan nonaktif (`estates.is_active = false`)**: pengguna perumahan itu tidak menerima `estate_id`/peran di JWT (klaim `estate_inactive = true`), sehingga semua RLS menutup dan UI menampilkan keadaan "perumahan nonaktif"; RPC publik `get_estate_public(slug)` melaporkan `is_active`. Perumahan nonaktif dilewati job yang hanya berarti bagi pengguna aktif (tagihan bulanan, pengingat, peringatan keamanan) tetapi **tetap** dicakup job retensi data. Efek penuh paling lama selama umur JWT (1 jam); `claims_version` dinaikkan agar klien yang terhubung segera menyegarkan token | Pengurus | Menghentikan layanan perumahan (mis. tunggakan langganan) tanpa menghapus data |
| D43 | **RBAC per perumahan yang dapat diatur Admin Sistem tanpa menulis ulang RLS.** (1) **Peran sistem = primitif penegak.** Delapan nilai peran di dokumen ini (tujuh nilai enum `app_role` + `warga` yang diturunkan) dan hak bawaannya tidak berubah; RLS, RPC, dan hook klaim tetap hanya memeriksa peran sistem. (2) **Peran kustom** (`estate_roles`) = paket bernama berisi 1–6 peran sistem (tanpa `super_admin`, tanpa `warga`, tanpa duplikat). Menetapkan peran kustom ke seorang warga **menciptakan baris `user_roles` biasa** yang diberi tag `source_estate_role_id`, sehingga semua policy/RPC langsung berlaku di sisi server; mengubah paket menyinkronkan semua pemegangnya, menghapus peran kustom mencabut baris bertag-nya. Peran yang sama yang dipegang langsung tidak pernah digandakan atau dicabut oleh peran kustom; dua peran kustom yang berbagi peran sistem tidak saling mencabut (tabel `estate_role_assignments` jadi sumber kebenaran). Paket berisi `ketua_rt` wajib membawa `rt_id` pada penetapan (hanya baris `ketua_rt` yang ber-RT). (3) **Penolakan halaman** (`estate_page_denies`): Admin Sistem boleh **menyembunyikan** pasangan (peran, path `/admin/...`) untuk perumahannya; hanya menyempitkan (tidak pernah memberi hak melebihi tabel bawaan `ADMIN_ACCESS`), tidak berlaku untuk `super_admin`, `/admin`, maupun `/admin/pengaturan/peran`. Ini pembatasan **UI/rute**, bukan perlindungan data: RLS tetap yang menentukan apa yang bisa dibaca/ditulis. Semua perubahan lewat RPC `security definer` (`super_admin` fresh + `aal2`, audit), tabel tertutup untuk tulis langsung. Detail, batas, dan matriks bawaan: `05-security.md` §3.5 | Pengurus | Tiap perumahan menyusun kepengurusannya sendiri (mis. "Wakil Bendahara", "Bendahara & Sekretaris") tanpa membongkar ±170 policy RLS yang sudah terbukti; peningkatan hak lewat paket tidak mungkin karena `super_admin` dikecualikan |
| D44 | Alarm panic yang tidak dibatalkan dalam 10 detik dikirim ke **seluruh perumahan** (semua warga terverifikasi + semua staf, kecuali pengirim), bukan hanya satu blok. Tahap awal (security bertugas + Ketua RT) dan jendela batal 10 detik tidak berubah. Mengubah D16/D17: eskalasi 60 detik tidak lagi menambah penerima karena staf sudah dapat di T+10 | Pengurus | Permintaan pengurus: semua penghuni harus tahu saat ada darurat |
| D45 | **IPL tersusun dari komponen dan bisa dikecualikan per rumah.** (1) Bendahara mengatur 1–12 komponen bernama (mis. Iuran Kas, Iuran Security, Iuran Sampah), masing-masing dengan riwayat tarif sendiri (`billing_components`, `billing_rates.component_id`); tarif dasar tetap sama untuk semua rumah. (2) Satu tagihan IPL per rumah per bulan tetap; `bills.amount` = jumlah komponen yang berlaku bagi rumah itu, rinciannya di `bill_items` (salinan nama dan nominal saat terbit). (3) Bendahara/Super Admin mengecualikan **satu rumah dari satu atau beberapa komponen** secara manual dengan alasan wajib dan batas bulan opsional (`unit_component_exemptions`; dicabut, tidak dihapus; tidak berlaku surut). (4) Rumah yang semua komponennya dikecualikan tidak ditagih bulan itu. (5) Laporan pemasukan per komponen (`get_component_report`) dihitung dari tagihan, bukan dari buku kas (kategori kas tetap `ipl`). Tagihan yang sudah terbit tidak pernah berubah. Pembayaran sebagian dan pengecualian otomatis menurut status hunian tidak termasuk | Pengurus | Rumah yang belum dihuni tetap membayar IPL kecuali iuran sampah; pengurus ingin rincian dan laporan per komponen |
| D46 | **Bukti transfer dicek AI lewat antrean, AI hanya memberi lencana.** (1) Setiap pembayaran transfer baru masuk antrean (`payment_proof_checks`) bila perumahan menyalakan fitur dan menyimpan kunci API `ai.sumopod.com`; pengiriman bukti warga tidak menunggu AI. (2) `pg_cron` tiap menit memicu Edge Function `verify-payment-proofs` yang mengklaim maksimal 5 pekerjaan, membaca bukti lewat URL bertanda tangan 10 menit, dan menyimpan hasil; maksimal 3 percobaan dan 300 pengecekan per hari per perumahan. (3) Putusan dihitung di kode: valid bila bukti transfer, tidak dimanipulasi, dan nominal sama persis dengan yang diajukan warga; tanggal dan rekening hanya informasi. (4) **AI tidak pernah menyetujui, menolak, atau menerbitkan kuitansi**; Bendahara tetap menyetujui dan boleh menyetujui sekaligus pembayaran bertanda Valid (AI). (5) Kunci API per perumahan di Vault (`sumopod_api_key:<estate_id>`), tidak pernah kembali ke klien; fitur mati bawaan dan hanya Super Admin (MFA) yang mengaturnya. (6) Gambar bukti (nama dan rekening) dikirim ke pihak ketiga; diungkapkan di Kebijakan Privasi. Bukti PDF, persetujuan otomatis, dan pengecekan ulang massal tidak termasuk | Pengurus | Mengurangi kerja Bendahara memeriksa bukti satu per satu tanpa menyerahkan keputusan uang kepada AI |
| D47 | **Daftar besar diambil per halaman dari server; notifikasi "Muat lebih banyak".** (1) Daftar rumah, Daftar warga, Daftar tagihan, Transaksi kas, Aset (admin), dan Vendor mengambil satu halaman per permintaan (`range` + hitungan tepat): 10 baris bawaan, pilihan 10/25/50/100, pencarian dan penyaring dijalankan di server dan mengembalikan ke halaman 1. (2) Kartu statistik tetap menunjukkan seluruh data yang cocok dengan penyaring, dihitung di server (hitungan `head` atau RPC `get_bill_summary`, `get_cash_tx_summary`, `get_resident_directory_summary`); kartu Daftar rumah menunjukkan seluruh perumahan. (3) Daftar warga memakai RPC `list_resident_directory` (`security invoker`, pencarian nama atau rumah); ekspor Excel membaca ulang dalam potongan 500 baris maksimal 20 kali (10.000 baris) dan memberi tahu bila terpotong. (4) Notifikasi: 5 per muatan dengan kursor `(created_at, id)`, daftar Semua dan Belum dibaca terpisah. (5) Batas lama `limit(300)` tagihan dan `limit(200)` kas dihapus; seluruh riwayat dapat ditelusuri. Halaman tidak disimpan di URL dan tidak ada pengurutan per kolom | Pengurus | Halaman ringan di HP, dan daftar tidak terpotong diam-diam di batas baris server |
| D48 | **Penerbitan otomatis tagihan IPL mengikuti tanggal terbit per perumahan.** (1) `estate_settings.ipl_issue_day` (1–28, bawaan 1) dan `ipl_auto_issue` (bawaan menyala) diatur Bendahara/Super Admin lewat `update_finance_settings`; (2) cron harian 00:05 WIB menerbitkan tagihan **bulan berjalan** hanya bila tanggal lokal perumahan sama dengan tanggal terbit (`private.run_auto_issue_for_estate`); (3) **revisi 2026-12-26:** tanggal terbit boleh melewati tanggal jatuh tempo. Bila tanggal terbit **lebih besar dari** tanggal jatuh tempo (mis. bayar dibuka tgl 26, jatuh tempo tgl 1), yang diterbitkan adalah tagihan **bulan berikutnya** sehingga jatuh tempo tidak pernah mendahului tanggal terbit; bila sama atau lebih kecil, tagihan bulan berjalan. Aturan lama (`finance.issue_day_after_due_day`, constraint tabel) dicabut; (4) hari yang terlewat tidak dikejar otomatis, tombol "Terbitkan Tagihan Bulan Ini" (idempoten, pilih periodenya) tetap menjadi cadangan; (5) perumahan yang sudah ada tetap terbit tanggal 1 | Pengurus | Pengurus ingin menentukan tanggal terbit sendiri tanpa menekan tombol tiap bulan |
| D49 | **Blok dapat dipindah ke RT lain, hanya lewat `move_block_to_rt`.** (1) Hanya Super Admin dengan aal2; RT tujuan harus aktif, di perumahan yang sama, dan berbeda dari RT sekarang; (2) yang ikut pindah: blok, semua rumahnya, keluarga yang belum `moved_out`, dan warga keluarga itu; (3) yang tetap di RT lama: tagihan, pembayaran, kuitansi, laporan, log tamu dan panic yang sudah ada, serta keluarga `moved_out`; data baru memakai RT baru lewat trigger dari rumah; (4) Ketua RT tidak berganti otomatis; (5) `UPDATE` langsung `blocks.rt_id` dicabut (hanya `name`, `map_image_path`, `sort_order` yang boleh), karena RT rumah disalin dari blok; (6) aksi dicatat di `audit_logs` (`rpc:move_block_to_rt`) | Pengurus | Blok salah RT saat dibuat tidak bisa diperbaiki tanpa SQL |
| D50 | **Iuran insidental (HUT RI, Maulid, perbaikan) mengikuti alur IPL: draf → periksa → terbitkan.** (1) Iuran disimpan sebagai **draf** (tanpa tagihan dan tanpa pemberitahuan), boleh diubah atau dibuang (`archived`, tidak dihapus); (2) tombol **Terbitkan** menampilkan jumlah rumah dan total sebelum dikonfirmasi, lalu membuat satu tagihan per rumah ditagih di RT sasaran; (3) warga dikabari lewat tiga jalur: push, notifikasi aplikasi "Iuran {nama} sudah dibuka" (nominal dan jatuh tempo), dan kartu "Iuran insidental" di beranda dengan nominal iuran itu sendiri; (4) bedanya dengan IPL: terbit per kegiatan, satu nominal per rumah, tanpa komponen dan pengecualian; (5) `UPDATE` langsung `levies` dicabut agar status tidak bisa diubah tanpa membuat tagihan | Pengurus | Pengurus ingin memeriksa iuran dulu sebelum warga menerima tagihannya |
| D51 | **Warga dapat menghapus tagihan di muka yang belum dibayar.** "Bayar di muka" menerbitkan tagihan bulan-bulan mendatang sekaligus; bila tidak jadi dibayar, tagihan itu menumpuk di beranda dan tunggakan. Tagihan yang dibuat lewat "Bayar di muka" kini bertanda `bills.is_advance`; penghuni rumah dapat membatalkannya lewat `cancel_advance_bill` selama berstatus `unpaid` (bukan yang sedang diverifikasi). Tagihan dibatalkan dengan alasan "Dibatalkan oleh warga" (tidak dihapus dari tabel) dan bulannya bisa ditambahkan lagi; tagihan terbitan Bendahara tidak bisa dibatalkan warga. Bila bulan itu kemudian diterbitkan (tombol atau jadwal), tagihan di muka warga untuk bulan tersebut menjadi tagihan terbitan (`is_advance` = false, label "(Bayar di Muka)" hilang) sehingga tidak bisa lagi dibatalkan | Pengurus | Tagihan di muka yang tidak jadi dibayar tampil sebagai belum dibayar |
| D52 | **Matriks Persetujuan: siapa menyetujui apa, di atas nominal berapa, diatur Super Admin.** (1) Lima proses: pengeluaran kas, pembebasan tagihan, pembatalan kuitansi, penerbitan iuran insidental, peminjaman aset; (2) satu aturan = rentang nominal (mulai Rp 0, bersambung, rentang terakhir tanpa batas) + nol sampai dua tingkat peran (`ketua_rw`, `sekretaris`, `bendahara`, `super_admin`; pinjam aset tanpa `bendahara`); (3) **bawaan = perilaku lama**: pengeluaran ≥ ambang dan semua pembebasan → Ketua RW, sisanya tanpa persetujuan; menyimpan matriks menggantikan bawaan untuk proses itu, "Kembalikan ke bawaan" menghapusnya; (4) dijaga di database: pemohon tidak menyetujui permintaannya sendiri, satu orang tidak mengisi dua tingkat, peran yang tidak dipegang siapa pun ditolak, Super Admin dapat menggantikan peran mana pun kecuali untuk permintaannya sendiri; (5) keputusan dicatat di `approval_steps` (tidak dihapus), perubahan matriks di audit log dan Ketua RW diberi tahu; (6) pembatalan kuitansi dan penerbitan iuran memakai `approval_requests` dan halaman Persetujuan; pengeluaran, pembebasan, dan pinjaman memakai status yang sudah ada dengan `approval_level` | Pengurus | Aturan persetujuan berbeda tiap proses dan tertanam di kode |
| D53 | **Jabatan paguyuban: nama peran per perumahan, dan peran kustom sebagai penyetuju.** (1) Super Admin dapat mengganti **nama tampilan** peran sistem (`estate_settings.role_labels`, mis. `ketua_rw` → "Ketua Paguyuban"); nama baru dipakai di seluruh aplikasi lewat `enums.app_role.*`, hak akses tidak berubah, dua peran tidak boleh bernama sama (`approval.label_taken`); (2) satu tingkat di Matriks Persetujuan boleh memuat **beberapa penyetuju, salah satunya cukup** ("Ketua atau Wakil Ketua"), dan penyetuju dapat berupa **peran kustom** (D43) selain peran sistem; (3) peran kustom hanya bisa menjadi penyetuju bila paketnya memuat `ketua_rw`, `sekretaris`, atau `bendahara` (pinjam aset: `ketua_rw` atau `sekretaris`) dan sudah dipegang seseorang; (4) peran kustom dicocokkan lebih dulu agar Wakil Ketua tercatat sebagai Wakil, bukan Ketua; (5) tidak ada mesin hierarki jabatan: urutan persetujuan tetap ditentukan matriks | Pengurus | Struktur pengurus paguyuban (Ketua, Wakil, Bendahara, Sekretaris, seksi) tidak sama dengan RW/RT |
