# 03 — Design System "Asri" untuk SatuPagar

> Target: **WCAG 2.2 level AA**. Semua pasangan warna di dokumen ini **sudah dihitung rasio kontrasnya** (rumus WCAG relative luminance). Jangan membuat pasangan warna baru tanpa mengecek kontras (target: teks ≥ 4.5:1, teks besar ≥ 18.66px bold/24px reguler ≥ 3:1, komponen UI & ikon bermakna ≥ 3:1).

## 1. Prinsip Desain

1. **Tenang & terpercaya** — warna hijau alam untuk rasa "rumah & lingkungan asri", aksen terakota seperti genteng. Uang dan keamanan butuh kesan stabil, bukan ramai.
2. **Jelas untuk semua umur** — teks dasar 16px, tombol besar, satu aksi utama per layar, label selalu terlihat (tidak hanya ikon).
3. **Status tidak pernah hanya warna** — selalu ikon + teks.
4. **Darurat selalu dekat** — tombol Darurat merah selalu tampil di top bar area warga (desktop dan HP), dan menu Keamanan > Darurat ada di sidebar.
5. **Mobile-first untuk warga & security, desktop-first untuk pengurus** — satu komponen, dua kepadatan.
6. **Memaafkan kesalahan** — konfirmasi untuk aksi berisiko, "Urungkan" untuk aksi ringan, draf tersimpan otomatis di form panjang.

## 2. Warna

### 2.1 Palet Dasar

**Primary — "Hijau Asri"** (identitas, aksi utama)
| Token | Hex | Pemakaian |
|---|---|---|
| `primary-50` | `#E8F5F1` | latar lembut, badge info primer |
| `primary-100` | `#CCEAE0` | hover latar, sel heatmap |
| `primary-200` | `#99D4C2` | border aktif lembut |
| `primary-300` | `#5FB9A0` | ilustrasi |
| `primary-400` | `#2C9C80` | ilustrasi, grafik |
| `primary-500` | `#0E8A70` | ikon besar/teks ≥ 24px saja (4.30:1 putih) |
| `primary-600` | `#0B7A64` | **tombol utama** (teks putih 5.27:1), link pada putih |
| `primary-700` | `#08614F` | hover/pressed tombol, link (7.41:1 pada putih), `theme-color` |
| `primary-800` | `#064C3E` | teks di atas `primary-50` (8.89:1) |
| `primary-900` | `#043A30` | header gelap |

**Accent — "Terakota"** (sorotan, CTA sekunder, ilustrasi; hemat dipakai)
| Token | Hex | Pemakaian |
|---|---|---|
| `accent-50` | `#FBEFE8` | latar sorotan |
| `accent-100` | `#F6D9CA` | |
| `accent-300` | `#E08D66` | ilustrasi |
| `accent-600` | `#B4532A` | tombol aksen (teks putih 4.99:1), badge "Baru" |
| `accent-700` | `#93401F` | teks di atas `accent-50` (6.22:1) |

**Neutral — "Abu Daun"** (sedikit kehijauan agar serasi)
| Token | Hex | Pemakaian |
|---|---|---|
| `neutral-0` | `#FFFFFF` | surface (kartu, input) |
| `bg` | `#FAF8F5` | latar halaman (krem hangat) |
| `neutral-50` | `#F4F6F5` | latar sekunder, baris tabel selang-seling |
| `neutral-100` | `#E6EAE8` | divider tebal, skeleton |
| `neutral-200` | `#D3D9D6` | divider/border dekoratif (non-interaktif) |
| `neutral-300` | `#B3BCB8` | ilustrasi, disabled border |
| `neutral-400` | `#7D8983` | **border input & kontrol** (3.63:1 putih; 3.43:1 pada bg) |
| `neutral-500` | `#66726D` | teks placeholder/meta minimum (5.01:1 putih) |
| `neutral-600` | `#4F5B56` | teks sekunder (7.09:1 putih; 6.69:1 bg) |
| `neutral-700` | `#3A4541` | ikon default |
| `neutral-900` | `#1C2421` | teks utama (14.97:1 pada bg) |

**Semantik**
| Peran | Latar lembut (`-50`) | Teks di latar lembut (`-800`) | Solid (teks putih) |
|---|---|---|---|
| Success / Lunas | `#E9F7EE` | `#0F5C2D` (7.34:1) | `success-700 #157A3D` (5.41:1) |
| Warning / Menunggu | `#FEF5E7` | `#7A4505` (7.25:1) | `warning-700 #A15C07` (5.19:1) |
| Danger / Gagal / Tunggakan | `#FDECEC` | `#8E1B1B` (7.92:1) | `danger-600 #C62828` (5.62:1) |
| Info | `#EAF2FB` | `#164A84` (7.92:1) | `info-700 #1D5FA8` (6.45:1) |
| **Panic** | — | — | `panic = danger-600 #C62828` + teks putih |

**Focus ring:** `info-700 #1D5FA8`, 2px solid + offset 2px (6.09:1 pada bg) — kontras ≥ 3:1 terhadap latar dan terhadap komponen.

### 2.2 Mode Gelap (direkomendasikan untuk security shift malam; tersedia untuk semua)
| Token | Hex | Kontras teruji |
|---|---|---|
| `bg` | `#0F1A17` | — |
| `surface` | `#17241F` | — |
| `surface-raised` | `#1F2E29` | — |
| `text` | `#ECF2EF` | 15.68:1 pada bg |
| `text-muted` | `#A9B8B1` | 7.78:1 pada surface |
| `border-control` | `#6B7B74` | 3.60:1 pada surface |
| `divider` | `#2B3A35` | dekoratif |
| `primary` (tombol) | `#4FC9A8`, teks tombol `#062019` | 8.35:1 ; primary sebagai teks pada bg 8.69:1 |
| `accent` | `#F0A07A` | 7.65:1 pada surface |
| `success` | `#6FD39A` | 8.76:1 |
| `warning` | `#F5C04A` | 9.57:1 |
| `danger` (teks) | `#FF8A80` | 7.03:1 ; tombol panic tetap `#C62828` + putih |
| `info` / focus | `#8DBDF5` | 8.20:1 / 9.09:1 |

### 2.3 Implementasi Token
- Token sebagai CSS variables di `src/styles/tokens.css` (`:root` dan `[data-theme="dark"]`), dipetakan ke Tailwind v4 lewat `@theme` (`--color-primary-600: …`).
- Token **semantik** yang dipakai komponen: `--color-bg`, `--color-surface`, `--color-text`, `--color-text-muted`, `--color-border-control`, `--color-divider`, `--color-action`, `--color-action-hover`, `--color-on-action`, `--color-focus`, `--color-success-*`, `--color-warning-*`, `--color-danger-*`, `--color-info-*`. Komponen **tidak** memakai hex langsung.
- Tema awal: Terang. Pilihan Terang, Gelap, dan Sistem tersedia di Akun → Tampilan. Mode Sistem mengikuti `prefers-color-scheme`.

### 2.4 Status → Warna + Ikon + Label (wajib konsisten)
| Domain | Status (enum DB) | Label UI | Gaya | Ikon (lucide) |
|---|---|---|---|---|
| Tagihan | `unpaid` | Belum bayar | danger-soft | `CircleAlert` |
| | `pending_verification` | Menunggu verifikasi | warning-soft | `Clock` |
| | `paid` | Lunas | success-soft | `CircleCheck` |
| | `waiver_pending` | Menunggu persetujuan pembebasan | warning-soft | `Hourglass` |
| | `waived` | Dibebaskan | info-soft | `HandHeart` |
| | `cancelled` | Dibatalkan | neutral | `CircleSlash` |
| Pembayaran | `pending` / `approved` / `rejected` | Diperiksa / Disetujui / Ditolak | warning / success / danger | `Clock` / `CircleCheck` / `CircleX` |
| KK | `pending_verification` / `verified` / `rejected` / `moved_out` | Menunggu verifikasi / Terverifikasi / Ditolak / Pindah | warning / success / danger / neutral | |
| Laporan | `new` / `in_progress` / `resolved` / `rejected` | Baru / Diproses / Selesai / Ditolak | info / warning / success / neutral | |
| Panic | `active` / `acknowledged` / `resolved` / `false_alarm` / `cancelled` | AKTIF / Ditangani / Selesai / Alarm palsu / Dibatalkan | panic solid (berkedip dimatikan bila reduced-motion) / warning / success / neutral / neutral | `Siren` |
| Tamu | `awaiting_host` / `checked_in` / `checked_out` / `denied` | Menunggu tuan rumah / Di dalam / Sudah keluar / Ditolak | warning / success / neutral / danger | |

Pemetaan lengkap enum ↔ label ada di `04-database-schema.md` §2 dan `src/locales/id.json` (`status.<domain>.<value>`).

### 2.5 Palet Grafik
- Kategorikal (urutan pakai): `#0B7A64`, `#B4532A`, `#1D5FA8`, `#A15C07`, `#7B3F8C`, `#4F5B56`. Bedakan seri juga dengan **pola/marker** dan label langsung, bukan legenda saja.
- Heatmap kepatuhan (5 kelas, **setiap sel berteks persentase**):
  | Rentang | Latar | Teks | Kontras |
  |---|---|---|---|
  | 0–49% | `#FDECEC` | `#8E1B1B` | 7.92:1 |
  | 50–74% | `#FEF5E7` | `#7A4505` | 7.25:1 |
  | 75–89% | `#CCEAE0` | `#064C3E` | 7.77:1 |
  | 90–99% | `#99D4C2` | `#043A30` | 7.59:1 |
  | 100% | `#0B7A64` | `#FFFFFF` | 5.27:1 |
  - Semua warna kategorikal ≥ 4.99:1 terhadap putih (aman sebagai garis/teks label).
- Setiap grafik punya tombol "Lihat sebagai tabel" dan `<figcaption>` ringkasan teks (mis. "Kepatuhan naik dari 72% ke 88% dalam 6 bulan").

## 3. Tipografi

- **Font:** **Plus Jakarta Sans** (desainer Indonesia, terbaca baik di layar kecil), self-host via `@fontsource-variable/plus-jakarta-sans`, `font-display: swap`. Fallback: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`.
- Angka nominal & tabel: `font-variant-numeric: tabular-nums`.
- Semua ukuran dalam `rem` (mendukung zoom 200% & pengaturan font OS).

| Token | Mobile (px/line-height) | Desktop | Berat | Pakai |
|---|---|---|---|---|
| `display` | 30/38 | 36/44 | 700 | angka besar dasbor, total tagihan |
| `h1` | 24/32 | 28/36 | 700 | judul halaman |
| `h2` | 20/28 | 22/30 | 600 | judul bagian |
| `h3` | 18/26 | 18/26 | 600 | judul kartu |
| `body` | **16/24** | 16/24 | 400 | teks dasar (minimum untuk konten) |
| `body-strong` | 16/24 | 16/24 | 600 | |
| `body-sm` | 14/20 | 14/20 | 400 | meta sekunder, tabel padat admin |
| `caption` | 13/18 | 13/18 | 500 | stempel waktu — **tidak** untuk info penting |
| `button` | 16/24 | 15/22 (admin padat) | 600 | |

**Mode Teks Besar** (Akun → Tampilan): menaikkan `html { font-size }` ke 112.5% atau 125%. Layout wajib tetap utuh (uji di 125% + zoom browser 200%).

Panjang baris konten 45–75 karakter (`max-w-prose`).

## 4. Spasi, Radius, Bayangan, Grid

- **Spasi** (basis 4px): `1=4, 2=8, 3=12, 4=16, 5=20, 6=24, 8=32, 10=40, 12=48, 16=64`. Padding halaman mobile 16, desktop 24–32. Jarak antar-kartu 12 (mobile) / 16 (desktop).
- **Radius:** `sm 8` (tombol kecil), `md 12` (tombol, input), `lg 16` (kartu), `xl 24` (bottom sheet, dialog, kartu hero), `full` (chip status, avatar, tombol panic).
- **Bayangan** (diwarnai hijau-abu, halus): `sm: 0 1px 2px rgb(28 36 33 / .06)`, `md: 0 4px 12px rgb(28 36 33 / .08)`, `lg: 0 12px 32px rgb(28 36 33 / .12)`. Gelap: pakai `surface-raised`, bukan bayangan.
- **Breakpoint:** `sm 640`, `md 768`, `lg 1024`, `xl 1280`. Warga: satu kolom ≤ 768, dua kolom di atas (maks lebar konten 1120). Admin: sidebar ≥ 1024, drawer di bawahnya.
- **Target sentuh:** minimal **44×44** px di area warga & admin (melebihi 24px WCAG 2.5.8); **56px** tinggi tombol aksi utama mode security; tombol panic nav 64px, layar darurat 168px.

## 5. Ikon, Ilustrasi, Gerak

- Ikon: **ikon CSS** (set Lucide via Iconify/Tailwind) lewat `src/components/icons`; ukuran 20 (inline) / 24 (nav) / 32 (kartu aksi). **Dilarang emoji** di UI. Ikon tanpa teks wajib `aria-label`; ikon dekoratif `aria-hidden` (otomatis). Setelah menambah impor ikon baru jalankan `node scripts/generate-icons.mjs`.
- Ilustrasi empty state: gaya garis sederhana dua warna (primary-300 + accent-300) bertema rumah, taman, gerbang. Selalu ada teks penjelas + aksi.
- Gerak: durasi 150–250ms `ease-out`; bottom sheet 250ms. `prefers-reduced-motion: reduce` → hilangkan transisi non-esensial, ganti animasi lingkaran tahan-panic dengan indikator angka "3…2…1" statis yang berganti.
- Tidak ada konten berkedip > 3×/detik (WCAG 2.3.1). Status panic "AKTIF" berdenyut 1×/1,5 s (opasitas), dimatikan di reduced-motion.

## 6. Komponen (HeroUI + Radix yang disesuaikan)

Tema HeroUI dipetakan ke token di §2 oleh `src/styles/heroui-theme.css` (`--accent` = `--wk-action`, dst.), sehingga komponen HeroUI dan utilitas kita memakai palet teruji yang sama di terang & gelap. Komponen HeroUI memakai CSS variable-nya sendiri; komponen aplikasi tetap memakai token semantik §2.3.

Setiap komponen punya state: default, hover, focus-visible, active/pressed, disabled, loading, error (jika relevan). Contoh ditulis di Storybook-lite (`src/components/ui/*.stories.tsx` opsional) atau halaman `/dev/ui` (hanya env dev).

| Komponen | Spesifikasi penting |
|---|---|
| **Button** | Varian: `primary` (primary-600/putih), `secondary` (primary-50/primary-800), `outline` (border neutral-400), `ghost`, `destructive` (danger-600/putih), `accent`. Ukuran: `md` 44px (default), `lg` 52px (CTA mobile), `sm` 36px (hanya tabel admin; area klik tetap ≥ 24px). Loading: spinner + teks tetap ("Menyimpan…"), `aria-busy`. Ikon kiri opsional. |
| **Input / Textarea** | Tinggi 44, border `neutral-400`, radius md, label di atas (selalu terlihat, bukan placeholder). Hint di bawah label. Error: border danger-600 + ikon + teks error `danger-800` di bawah, `aria-invalid`, `aria-describedby`. Wajib: tanda "(wajib)" teks, bukan hanya `*`. |
| **MoneyInput** | Prefiks "Rp", format ribuan saat ketik (`150.000`), `inputmode="numeric"`, nilai disimpan integer. |
| **PhoneInput** | Prefiks `+62`, normalisasi `08xx` → `628xx`, `inputmode="tel"`, `autocomplete="tel"`. |
| **NIKInput** | 16 digit, `inputmode="numeric"`, `autocomplete="off"`, tampil dikelompokkan `3275 0112 3456 0012`, tombol tampil/sembunyi; setelah tersimpan berubah menjadi teks tersamar + tombol "Ganti NIK". |
| **Select / Combobox** | Radix Select / Command; dapat dicari (mis. pilih rumah "C-12"). |
| **DatePicker** | Kalender + input teks `dd/mm/yyyy` (alternatif keyboard). Locale id, minggu mulai Senin. |
| **FileUpload** | Tombol "Pilih file" + area tarik-lepas (tarik bukan satu-satunya cara, WCAG 2.5.7) + "Ambil foto" (kamera, mobile). Pratinjau thumbnail, progres, hapus. Validasi tipe & ukuran sebelum unggah dengan pesan jelas. |
| **Card** | surface putih, radius lg, padding 16, bayangan sm. Kartu yang bisa diklik: seluruh kartu satu `<a>`/`<button>`, focus ring di kartu. |
| **StatCard** | label (body-sm muted), angka (display), delta dengan ikon panah + teks ("naik 4%"), tautan detail. |
| **StatusBadge** | Dari tabel §2.4; tinggi 24, radius sm, ikon 14 + label. |
| **DataTable** | TanStack Table; header sortable (`aria-sort`), filter di atas, pilihan baris (checkbox ber-label), aksi massal, paginasi. **≤ 768px berubah jadi daftar kartu**. Sticky header. Baris kosong → EmptyState. |
| **Tabs** | Radix Tabs; panah kiri/kanan berpindah. Di mobile bisa scroll horizontal dengan indikator. |
| **Dialog** | Radix Dialog; fokus terjebak, Esc menutup, fokus kembali ke pemicu. Mobile: tampil sebagai bottom sheet. Judul wajib. |
| **ConfirmDialog** | Untuk aksi tak dapat dibatalkan: judul berupa pertanyaan, isi menjelaskan akibat, tombol aksi berlabel spesifik ("Tolak pembayaran", bukan "OK"). |
| **Toast** (sonner) | Atas-tengah mobile / bawah-kanan desktop; `role="status"`; minimal 5 s, berhenti saat hover/fokus; aksi "Urungkan" bila relevan. Error penting **bukan** toast — gunakan Alert inline. |
| **Alert/Banner** | Info/sukses/peringatan/bahaya dengan ikon + judul + teks + aksi. |
| **EmptyState** | Ilustrasi, judul, penjelasan, 1 aksi utama. |
| **Skeleton** | Untuk muatan > 300ms; `aria-busy` di kontainer. |
| **Timeline** | Riwayat status (tagihan, laporan, panic): ikon, label, waktu, pelaku. |
| **Stepper** | Proses bertahap (bayar: Pilih tagihan → Transfer → Unggah bukti). `aria-current="step"`. |
| **DashboardShell + Sidebar** (semua peran) | Satu layout dasbor: sidebar kiri **induk → submenu** (`src/components/layout/navigation.ts`, `SidebarNav`), top bar tipis berisi breadcrumb, notifikasi, dan tombol **Darurat** (warga). Desktop ≥1024: sidebar 288px, bisa diciutkan menjadi rail ikon 76px (disimpan di `localStorage`). <1024: drawer dengan fokus terjebak (Radix Dialog) dibuka tombol menu. Grup yang memuat halaman aktif terbuka otomatis; item aktif memakai `aria-current="page"` + latar penuh (bukan warna saja), dan hanya item paling spesifik yang menyala. Tidak ada bottom nav/top nav. |
| **Hak akses menu** | Item menu difilter oleh `filterNav` memakai `ADMIN_ACCESS` dan penolakan halaman perumahan (D43, `02` §5.2); grup tanpa item disembunyikan; halaman yang disembunyikan juga ditolak oleh `resolveGuard` (/403). Akun tanpa rumah tidak melihat Tagihan/Keluarga/Tamu dst.; pemilik non-penghuni hanya melihat Tagihan, Riwayat, Akun, Notifikasi. |
| **Menu Admin** | Dasbor · Master Data (Data Warga, RT/Blok/Rumah, Tarif IPL, Iuran Insidental, Kas & Rekening, Aset, Fasilitas, Vendor) · Kependudukan · Keuangan · Keamanan · Komunitas · Operasional · Pengaturan. Warga: Beranda · Keuangan · Keluarga & Tamu · Keamanan · Info & Kegiatan · Layanan · Akun. Security: Beranda Jaga · Tamu · Jadwal. Badge antrean tampil di item dan di induk saat tertutup. |
| **PageHeader** | Tombol kembali (mobile), judul h1, aksi utama kanan. |
| **PanicButton** | Lihat §7.4. |
| **QRCard** | QR ≥ 240px, kontras hitam-putih murni, nama tamu, berlaku s/d, tombol Bagikan/Unduh. Kecerahan layar tidak diubah otomatis. |
| **ScannerView** | Kamera penuh, bingkai bidik, tombol senter, tombol "Ketik kode manual" (alternatif). Hasil diumumkan via `aria-live`. |
| **Charts** | Recharts dengan palet §2.5, tooltip juga bisa diakses keyboard, tombol tabel alternatif. |

## 7. Pola Layar & Sketsa

### 7.1 Beranda Warga (mobile 360–430px)
```
┌──────────────────────────────────────┐
│ Selamat pagi, Bu Sari        🔔(3)  │  ← h2 + tombol notifikasi ber-label
│ Blok C-12 · RT 03                    │
├──────────────────────────────────────┤
│ ┌──────────────────────────────────┐ │
│ │ IPL Desember 2026                │ │  ← kartu tagihan (paling penting)
│ │ Rp 150.000    [⚠ Belum bayar]    │ │
│ │ Jatuh tempo 10 Des               │ │
│ │ [      Bayar sekarang       ]    │ │  ← tombol lg primary
│ └──────────────────────────────────┘ │
│ 🛡 Security bertugas: Pak Joko (Pos 1)│
│                                      │
│ Akses cepat                          │
│ [🧾Tamu] [📣Lapor] [📦Pinjam] [🗳Voting]│  ← grid 4 kolom, ikon+label, 72px
│ [📹CCTV] [🏪UMKM] [📅Kegiatan][💰Kas] │
│                                      │
│ Pengumuman terbaru         Lihat semua│
│ 📌 Kerja bakti Minggu 14 Des         │
│    Kegiatan · 2 jam lalu             │
│ ─────────────────────────────────    │
│ Jadwal fogging Blok A–D              │
│                                      │
│ Kegiatan minggu ini                  │
│ Min 14 · 06.00  Senam pagi · Lapangan│
├──────────────────────────────────────┤
│ ☰ menu   Beranda › Tagihan   [Darurat] [lonceng] │  ← sidebar kiri (drawer di HP)
└──────────────────────────────────────┘
```

### 7.2 Bayar IPL (stepper 3 langkah)
```
Langkah 1 dari 3 · Pilih tagihan
☑ Oktober 2026      Rp 150.000  [Belum bayar]
☑ November 2026     Rp 150.000  [Belum bayar]
☑ Desember 2026     Rp 150.000  [Belum bayar]
☐ + Bayar bulan berikutnya (Jan 2027)
──────────────────────────────
Total                  Rp 450.000
[            Lanjut            ]

Langkah 2 dari 3 · Transfer
Transfer tepat Rp 450.000 ke:
Bank BCA · 123 456 7890  [Salin]
a.n. Paguyuban Warga KIR 2
ⓘ Simpan bukti transfer, Anda perlu mengunggahnya.
[      Saya sudah transfer      ]

Langkah 3 dari 3 · Unggah bukti
[📷 Ambil foto]  [📁 Pilih file]
Tanggal transfer  [10/12/2026]
Bank asal (opsional) [ BRI ▾ ]
[         Kirim bukti          ]
→ Sukses: "Bukti terkirim. Bendahara akan memeriksa dalam 1–2 hari.
   Kami kabari lewat notifikasi."
```

### 7.3 Verifikasi Pembayaran — Bendahara (desktop ≥ 1024)
```
┌ Sidebar ┐┌ Verifikasi Pembayaran (12 menunggu) ───────────────────────────┐
│ Keuangan││ Filter: [RT ▾] [Metode ▾] [Cari rumah…]                         │
│ >Verif 12││┌ Antrean ─────────────┐┌ Detail ───────────────────────────────┐│
│ Tagihan ││ │▶ C-12 Bu Sari        ││ C-12 · Bu Sari · RT 03                ││
│ Kas     ││ │  Rp450.000 · 2 hr lalu││ Tagihan: Okt, Nov, Des 2026 = 450.000 ││
│ Laporan ││ │  A-03 Pak Budi       ││ Transfer: 10 Des, BRI → BCA          ││
│ Kepatuhan││ │  Rp150.000 · 1 hr    ││ ┌─────────────────────┐              ││
│         ││ │  …                   ││ │  [gambar bukti,     │  🔍 Perbesar ││
│         ││ └──────────────────────┘│ │   zoom & putar]     │              ││
│         ││                          │ └─────────────────────┘              ││
│         ││                          │ Nominal di bukti cocok? ○Ya ○Tidak   ││
│         ││                          │ [✓ Setujui (A)]  [✕ Tolak (R)]       ││
│         ││                          │ Pintasan: J/K pindah antrean          ││
└─────────┘└──────────────────────────┴───────────────────────────────────────┘
```
Pintasan keyboard satu huruf (A/R/J/K) **hanya aktif saat fokus di panel antrean** dan bisa dimatikan (WCAG 2.1.4).

### 7.4 Panic Button
```
Layar /darurat (dibuka dari tombol tengah)
┌──────────────────────────────────┐
│   Darurat                         │
│   Tekan dan tahan 3 detik         │
│                                   │
│          ╭───────────╮            │
│          │    🚨     │  168px     │  ← lingkaran danger-600, progres
│          │  TAHAN    │            │     ring putih mengisi 3 detik
│          ╰───────────╯            │
│                                   │
│   Sulit menahan? [Kirim dengan    │  ← alternatif satu ketuk → konfirmasi
│                   konfirmasi]     │
│   ☎ Telepon Pos Security 0812…    │
└──────────────────────────────────┘
Setelah terkirim:
┌──────────────────────────────────┐
│ ● SINYAL DARURAT TERKIRIM         │ ← aria-live assertive
│ Pilih jenis (opsional, 5 dtk):    │
│ [🔥 Kebakaran ] [🚨 Kejahatan ]    │  ← tombol 2×2, 96px tinggi
│ [🏥 Medis     ] [⚠ Lainnya   ]    │
│ Tetangga diberi tahu dalam 8 dtk  │
│ [  Batalkan (tidak sengaja)  ]    │
│ Status: Menunggu respons security │
│ ✓ Pak Joko menuju lokasi (14.03)  │
└──────────────────────────────────┘
```

### 7.5 Mode Security (APK, tema gelap default)
```
┌──────────────────────────────────┐
│ Pak Joko · Shift Malam 22–06      │
│ Pos Utama   [Selesai jaga]        │
├──────────────────────────────────┤
│ ⚠ 1 PANIC AKTIF  C-12 Kebakaran  │ ← banner merah, tap → detail
├──────────────────────────────────┤
│ [   📷  SCAN QR TAMU   ]   56px   │
│ [   ✍  TAMU TANPA QR   ]   56px   │
│ [   🛵  KURIR / OJOL    ]   56px   │
├──────────────────────────────────┤
│ Tamu di dalam (7)       Lihat     │
│ Budi → C-12  masuk 21.40 [Keluar] │
│ Menunggu tuan rumah (1)           │
│ Andi → A-03  ⏳ 1:24              │
└──────────────────────────────────┘
Alarm panic (layar penuh, mengalahkan layar kunci):
┌──────────────────────────────────┐
│ 🚨 DARURAT — KEBAKARAN            │
│ Blok C-12 · RT 03                 │
│ Bu Sari · 0812-xxxx  [☎ Telepon]  │
│ [denah blok, C-12 berkedip]       │
│ [   SAYA MENUJU LOKASI   ] 64px   │
│ [ Matikan suara ]                 │
└──────────────────────────────────┘
```

### 7.6 Dasbor Kepatuhan (desktop)
```
[88% rumah lunas Des] [Rp 66,0 jt / 75,0 jt] [23 rumah ≥3 bln] [12 menunggu verif]
┌ Tren 12 bulan (garis % + batang Rp) ─────────┐ [Lihat sebagai tabel]
└───────────────────────────────────────────────┘
Peta panas Blok × Bulan
        Jul  Agu  Sep  Okt  Nov  Des
Blok A  95%  97%  92%  90%  96%  88%
Blok B  71%  74%  80%  78%  83%  69%
...
Rumah menunggak   [Kirim pengingat ke terpilih]
☐ B-07 Pak X  4 bulan  Rp600.000  terakhir bayar Agu 2026
```

### 7.7 Kartu QR Tamu (publik `/g/{token}`)
```
SatuPagar — Kartu Tamu
[ QR 260px ]
Budi Santoso
Tujuan: Blok C
Berlaku: 10 Des 2026, 00.00–23.59
Tunjukkan QR ini ke petugas di gerbang.
```

### 7.8 Struktur Admin (desktop)
Sidebar kiri 264px · konten maks 1280px · halaman daftar = PageHeader + filter bar + DataTable; halaman detail = dua kolom (info utama 2/3, panel samping status/riwayat 1/3).

## 8. Konten & Microcopy

- Sapaan **"Anda"**, kalimat aktif dan pendek. Nama tombol = kata kerja + objek ("Kirim bukti", "Setujui pembayaran").
- Hindari jargon: "Bukti transfer", bukan "proof of payment"; "Rumah", bukan "unit"; "Data keluarga", bukan "household".
- Pesan error = apa yang salah + cara memperbaiki: "Ukuran file 8 MB terlalu besar. Maksimal 5 MB — coba foto ulang atau kompres PDF."
- Konfirmasi menyebut akibat: "Pembayaran ditolak. Bu Sari akan menerima alasan penolakan dan bisa mengunggah ulang."
- Angka & waktu relatif + absolut: "2 jam lalu" dengan `title`/teks pendukung "10 Des 2026, 08.15".
- Status darurat memakai huruf kapital terbatas hanya untuk "DARURAT"/"AKTIF".

## 9. Aksesibilitas (WCAG 2.2 AA)

### 9.1 Aturan Implementasi
| Kriteria | Aturan konkret di aplikasi ini |
|---|---|
| 1.1.1 Teks alternatif | Foto laporan/UMKM: alt dari judul + "foto 1 dari 3". Bukti transfer: "Bukti transfer dari C-12, 10 Des". Ikon dekoratif `aria-hidden`. |
| 1.3.1 Info & relasi | Heading berurutan (satu `h1` per halaman), landmark `header/nav/main/aside`, tabel data pakai `<th scope>`, form pakai `<label for>`, grup radio pakai `fieldset/legend`. |
| 1.3.5 Tujuan input | `autocomplete` pada nama, email, tel, password (`current-password`/`new-password`), `one-time-code`. |
| 1.4.1 Penggunaan warna | Status = ikon + teks. Link dalam paragraf bergaris bawah. Heatmap bertekst. |
| 1.4.3 / 1.4.11 Kontras | Gunakan hanya pasangan di §2. Border kontrol `neutral-400`. |
| 1.4.4 / 1.4.10 Ubah ukuran & reflow | Unit `rem`; tidak ada scroll horizontal pada lebar 320 CSS px (kecuali tabel data — beri scroll di kontainernya sendiri). |
| 1.4.12 Spasi teks | Tidak ada tinggi tetap pada kontainer teks. |
| 1.4.13 Konten hover/fokus | Tooltip dapat ditutup (Esc), dapat di-hover, tetap tampil. |
| 2.1.1 / 2.1.2 Keyboard | Semua aksi bisa dengan keyboard; tidak ada jebakan fokus (kecuali dialog modal yang benar). |
| 2.1.4 Pintasan karakter | Pintasan satu huruf bisa dimatikan & hanya aktif saat fokus di komponen. |
| 2.2.1 Batas waktu | Sesi habis: peringatan 2 menit sebelumnya + "Perpanjang". Tampilan NIK 60 detik: bisa diperpanjang. Jendela batal panic 10 detik adalah batas waktu keselamatan (pengecualian *real-time*), tetapi pembatalan tetap mungkin setelahnya (dengan alasan). |
| 2.3.1 Kedipan | Tidak ada kedip > 3×/detik. |
| 2.4.1 Bypass | Tautan "Langsung ke konten" sebagai elemen fokus pertama. |
| 2.4.2 Judul halaman | `document.title` = "Halaman — SatuPagar" diatur setiap route. |
| 2.4.3 / 2.4.7 Fokus | Urutan logis; focus ring §2.1 selalu terlihat (`:focus-visible`). Setelah navigasi route, fokus dipindah ke `h1`. |
| 2.4.11 Fokus tidak tertutup | Bottom nav & header sticky tidak menutupi elemen berfokus: `scroll-padding-bottom: 88px; scroll-padding-top: 72px`. |
| 2.5.1 Gestur | Tahan-3-detik panic punya alternatif satu ketuk + konfirmasi. Geser (swipe) selalu punya tombol. |
| 2.5.3 Label dalam nama | Nama aksesibel memuat teks terlihat. |
| 2.5.7 Gerakan menyeret | Unggah file, urut opsi voting, kalender: ada alternatif tombol. |
| 2.5.8 Ukuran target | Minimum 44×44 (melebihi syarat 24). |
| 3.1.1 Bahasa | `<html lang="id">`. |
| 3.2.6 Bantuan konsisten | Tautan "Bantuan" & nomor pos security di lokasi yang sama (menu Akun & footer admin). |
| 3.3.1 / 3.3.3 Error | Pesan error teks spesifik + saran. |
| 3.3.4 Pencegahan error (keuangan/hukum) | Pembayaran & voting: layar ringkasan sebelum kirim; voting tidak dapat diubah → konfirmasi eksplisit. Verifikasi bendahara: tolak bisa diurungkan 10 detik. |
| 3.3.7 Entri berulang | Data rumah/nama otomatis terisi; tidak meminta ulang info yang sudah diberikan dalam proses yang sama. |
| 3.3.8 Autentikasi aksesibel | Boleh tempel password & pengelola sandi; tanpa CAPTCHA kognitif; OTP bisa ditempel (`autocomplete="one-time-code"`). |
| 4.1.2 Nama, peran, nilai | Komponen Radix; custom control wajib `role`/`aria-*` benar. |
| 4.1.3 Pesan status | Toast `role="status"`; status panic `aria-live="assertive"`; hasil scan QR `aria-live="polite"`. |

### 9.2 Pengujian Otomatis
- `@axe-core/playwright` pada setiap halaman di E2E (tag `wcag2a, wcag2aa, wcag21aa, wcag22aa`) → 0 pelanggaran serius/kritis.
- `eslint-plugin-jsx-a11y` mode `strict`.

### 9.3 Checklist Manual per Fase
- [ ] Navigasi penuh hanya keyboard di alur kritis (daftar, bayar, verifikasi, panic, tamu, voting).
- [ ] NVDA + Chrome (desktop) dan TalkBack (APK) pada alur kritis.
- [ ] Zoom 200% dan lebar 320px — tidak ada konten terpotong.
- [ ] Mode Teks Besar 125%.
- [ ] Mode gelap: semua layar terbaca.
- [ ] `prefers-reduced-motion`.
- [ ] Uji dengan 3 warga lansia (55+) untuk bayar IPL & panic.

## 10. Identitas Merek SatuPagar

- **Nama & tagline:** SatuPagar — "Satu pagar, satu kebersamaan." (`src/lib/brand.ts`).
- **Logo:** lima tiang pagar; atap tiang membentuk siluet rumah, tiang tengah berwarna terakota (satu di antara banyak). Latar gradien Hijau Asri (`#14A688` → `#075543`). Komponen: `src/components/brand/Logo.tsx` (`Logo`, `LogoMark`); sumber SVG: `public/favicon.svg`.
- **Aset turunan** (dibuat ulang dengan `node scripts/generate-brand-assets.mjs`): `favicon.svg`, `favicon.ico`, `icons/favicon-32.png`, `icons/icon-192.png`, `icons/icon-512.png`, `icons/maskable-512.png` (zona aman 80%), `icons/apple-touch-icon.png`, `og-image.png`.
- **Permukaan hero** (`.sp-hero`): gradien `--wk-hero-from` → `--wk-hero-to`, teks `--wk-on-hero` / `--wk-on-hero-muted` (kontras diuji di `scripts/contrast-pairs.ts`). Dipakai untuk kartu tagihan beranda dan panel merek halaman masuk.
- **Penamaan:** jangan menulis nama produk langsung; pakai `APP_NAME`/`t('app.name')`. "KIR 2" hanya nama perumahan (`estates.name`).

## 10b. Pola Daftar Besar: Paginasi dan Muat Lebih Banyak (D47)

- **Tabel dan daftar kartu besar** diambil per halaman dari server dan diberi `PaginationBar` (`src/components/common`): ringkasan "Menampilkan 11–20 dari 480" (`aria-live="polite"`), tombol Sebelumnya/Berikutnya berlabel teks, nomor halaman (pertama, terakhir, halaman aktif ± 1, elipsis; halaman aktif `aria-current="page"`), pilihan "Per halaman" 10/25/50/100 (bawaan 10). Semua kontrol berukuran sentuh ≥ 44 px dan nonaktif saat memuat.
- Status halaman memakai `usePageState(kunciPenyaring)`: halaman kembali ke 1 saat penyaring atau ukuran halaman berubah dan dijepit ke halaman terakhir bila data menyusut. Kueri memakai `placeholderData: keepPreviousData` agar tabel tidak berkedip. Pencarian diberi jeda 300 ms (`useDebouncedValue`).
- Kartu statistik di atas daftar **tidak** dihitung dari baris halaman: angkanya dari server untuk seluruh data yang cocok.
- **Daftar yang bertambah dari atas** (notifikasi) memakai tombol "Muat lebih banyak" dengan kursor, bukan nomor halaman.

## 11. Pola Halaman Dasbor

Setiap halaman daftar/ringkasan memakai komponen di `src/components/dashboard/`:

| Komponen | Fungsi |
|---|---|
| `StatGrid` + `StatCard` | Baris KPI (2 kolom di HP, 4 di desktop); ikon disembunyikan di HP; angka mengecil otomatis (`clamp`) dan tidak dipatah. |
| `FilterBar` | Kartu filter: kolom pencarian/filter di kiri, aksi (ekspor, dll.) di kanan; menumpuk di HP. |
| `DataPanel` | Kartu berjudul (judul + jumlah + aksi) untuk tabel/daftar; `flush` agar tabel mepet tepi. |
| `.sp-table` | Gaya tabel global (header lengket, hover, pemisah tipis). Tabel padat lain sudah memakainya. |
| `.sp-table--stack` | Di bawah 768px baris tabel menjadi kartu berlabel (`data-label` wajib di setiap `td`); dipakai Daftar Warga dan Daftar Tagihan. |

Halaman yang sudah memakai pola ini: Daftar Warga/Tagihan, tiket perawatan, vendor, dokumen, serta (2026-12-14) Buku Kas Harian, Kas & Rekening, pengumuman, kegiatan, aset, moderasi UMKM, CCTV, riwayat darurat (admin), struktur RT/blok/rumah, dan jadwal security (hanya baris KPI). Daftar yang berupa kartu foto (aset) tetap `<ul>` berisi kartu di dalam `DataPanel` agar judul item tetap heading; riwayat darurat area security tetap baris sentuh besar (≥56px), bukan tabel.

### 11.1 Area `platform` (konsol platform, D41)
`DashboardShell area="platform"` (`PlatformAppShell`) dipakai halaman `/platform`: satu grup menu "Perumahan", tanpa tombol panic, lonceng notifikasi, bantuan, atau tautan area warga/pengurus, dan nama pengguna diambil dari email (tidak membaca tabel `profiles`). Halaman daftar perumahan memakai pola di atas (`StatGrid` 4 KPI, `FilterBar` cari + status, `DataPanel` + `.sp-table--stack` dengan `data-label`). Aksi per baris (undang admin pertama, salin tautan, aktifkan/nonaktifkan) memakai tombol `sm` ber-`aria-label` yang memuat nama perumahan. Dialog (`Dialog`/`ConfirmDialog`) dirender hanya saat terbuka sehingga fokus kembali ke pemicu; hasil dikabarkan lewat `role="status"` dan galat lewat `role="alert"`. Status perumahan memakai `StatusBadge domain="estate"` (aktif = success, nonaktif = netral dengan ikon, bukan warna saja).

Layar tenant (`TenantScreen`: tidak ditemukan, nonaktif, gagal muat, salah alamat) memakai tata letak minimal bermerek (logo, `main#main`, `h1`) dan bekerja di luar router.

Uji responsif: `e2e/responsive-sweep.spec.ts` membuka seluruh rute warga, security, dan admin di 320/768/1366 px dan memastikan tidak ada gulir horizontal.

### 11.2 Peran & Akses (RBAC per perumahan, D43)
Halaman `/admin/pengaturan/peran` (hanya `super_admin`) berisi empat tab (`Tabs`, satu `h1` "Manajemen peran"); tab aktif awal tetap **Penugasan** sehingga layar lama tidak berubah.

| Tab | Isi dan perilaku |
|---|---|
| **Penugasan** | Layar lama: cari akun, beri/cabut peran sistem, undang staf non-warga. Baris peran yang dihasilkan peran kustom diberi lencana teks "dari peran kustom: <nama>" dan tombol cabutnya nonaktif dengan penjelasan terlihat (`aria-describedby`); cabut lewat tab Peran kustom. |
| **Peran kustom** | `DataPanel` + `.sp-table--stack`: nama + deskripsi, chip paket peran sistem (teks, bukan warna saja), jumlah pemegang, aksi Pemegang/Ubah/Hapus (tombol `sm` ber-`aria-label` memuat nama peran). Dialog buat/ubah: nama (2–60), deskripsi (≤300, penghitung), kotak centang per peran sistem dengan satu kalimat penjelas (`super_admin` tidak ditawarkan), `Alert` peringatan bahwa paket memberi **hak penuh** tiap peran yang dicentang, validasi langsung (saat blur/setelah kirim) dan fokus ke isian salah pertama. Dialog Pemegang: daftar + Cabut (ConfirmDialog), penetapan baru lewat pemilih akun yang sama dengan Penugasan, dan pilihan RT wajib bila paket memuat `ketua_rt`. Hapus memakai ConfirmDialog yang menyebut akibat bagi pemegang. Dialog dirender hanya saat terbuka (fokus kembali ke pemicu); setelah hapus fokus pindah ke tombol "Buat peran kustom". |
| **Akses menu** | `Alert` peringatan: hanya menyembunyikan menu/halaman, bukan perlindungan data. Panel "Kembalikan ke bawaan" (per peran + global, keduanya ConfirmDialog), catatan Admin Sistem terkunci "selalu penuh". Matriks halaman × lima peran, satu tabel per grup menu (`aria-label` memuat nama grup); tiap sel adalah `Checkbox` ber-nama "<peran> dapat membuka <halaman>"; hanya sel yang diizinkan secara bawaan yang aktif, sisanya redup dan nonaktif (legenda menjelaskannya). `/admin`, `/admin/pengaturan/peran`, dan halaman tanpa peran pengurus bawaan tidak ditampilkan. Di bawah 768px tiap baris menjadi kartu berlabel (`.sp-table--stack`, tanpa gulir horizontal) dan tetap dapat dioperasikan keyboard (Tab + Spasi). |
| **Matriks bawaan** | Hanya baca: tabel peran (nama, ringkasan, yang dikelola; teks di i18n `rbac.role_info`) dan akses halaman bawaan dari `ADMIN_ACCESS` (ikon centang/strip + teks tersembunyi "Boleh"/"Tidak"). |

Hasil simpan dikabarkan lewat live region `role="status"` (`StatusMessage`), galat lewat `Alert` `role="alert"` dengan pesan di `rbac.*` (setiap kunci galat backend punya padanan Indonesia). Tabel/daftar memakai pola §11; ikon hanya dari `@/components/icons`.

### 11.3 Beranda Warga: dasbor analitik ramah lansia (`src/features/home/ResidentHomePage.tsx`)

Beranda warga memakai pola dasbor yang sama dengan admin, tetapi tetap sederhana: satu aksi utama (kartu IPL hijau), angka besar, teks selalu terlihat, grafik selalu punya ringkasan kalimat dan tabel pengganti.

| Bagian (urutan di HP) | Isi | Catatan |
|---|---|---|
| Hero | Kartu IPL bulan ini (tombol "Bayar tagihan"/"Lihat tagihan") + baris chip: tagihan belum dibayar, sedang diverifikasi, saldo deposit | Chip berlatar putih, teks `#064C3E`, ikon + teks (bukan warna saja). Chip "diverifikasi" hanya tampil bila ada. |
| Ringkasan (`StatGrid`, h2) | Tagihan belum dibayar (Rp), pembayaran sedang diverifikasi, saldo deposit, laporan saya yang diproses | 2 kolom di HP, 4 di `xl`. Sumber: RPC `get_unit_balance`; laporan dari `list_reports('mine')`. Kartu laporan hanya untuk peran `warga`. |
| Akses cepat (h2) | Ubin 2 kolom (HP) × 4 kolom (≥768px), tinggi ≥ 72px, ikon dalam chip 48px + label 16px selalu terlihat | Disaring dengan `canSeeItem` (aturan yang sama dengan sidebar) sehingga tidak ada tautan mati. Akun pemilik-saja melihat Tagihan, Riwayat bayar, Notifikasi. |
| Pengumuman terbaru (h2) | 5 terbaru: kategori (teks), penanda "Disematkan" (ikon + teks), tanggal relatif + absolut, tautan ke detail, tombol "Lihat semua pengumuman" | Komponen `ResidentAnnouncementsWidget`. |
| Grafik (h2, kartu h3) | "Riwayat iuran 12 bulan" (batang bertumpuk: Lunas polos, Diverifikasi bergaris, Belum dibayar bertitik) dan "Kas lingkungan" (pemasukan polos vs pengeluaran bergaris, 6 bulan) | Selalu `ChartCard` + `CHART_COLORS`: kalimat ringkasan ("Saldo kas lingkungan Rp …"), tombol "Lihat sebagai tabel", pola isian selain warna, label sumbu 14px. Dimuat malas (`React.lazy`) agar recharts tidak masuk bundel awal. Kas lingkungan tidak memuat nama pembayar. Grafik kas hanya untuk peran `warga` (RPC `get_cash_summary`). |
| Agenda dan suara warga (h2) | 3 kegiatan terdekat dalam 7 hari (tautan RSVP bila `rsvp_enabled`), banner voting terbuka bila rumah ini masih bisa memilih, blok security bertugas + nomor pos + banner Android | Banner voting hanya untuk warga berumah (RPC `my_vote_status`). |

Tata letak: satu kolom di HP; dari `lg`, hero/ringkasan/akses cepat selebar penuh lalu dua kolom (grafik kiri, pengumuman + agenda kanan). Urutan DOM mengikuti urutan HP (pengumuman, grafik, agenda). Setiap widget hanya meminta data bila halaman tujuannya boleh dibuka akun itu (`filterNav(RESIDENT_NAV, 'warga', claims)`), jadi akun pemilik-saja atau warga tanpa rumah tidak memicu galat RLS. Gerak transisi dimatikan saat `prefers-reduced-motion`; grafik tidak beranimasi.

### 11.4 Dasbor Pengurus (`src/features/home/AdminHomePage.tsx`)

Dasbor `/admin` mengikuti peran: tiap widget hanya muncul bila peran itu boleh membaca sumber datanya (`getDashboardAccess` di `adminDashboardModel.ts`, mengikuti aturan RPC/RLS), jadi tidak ada panggilan yang berakhir "forbidden". `h1` tetap "Dasbor Pengurus".

| Bagian | Isi | Catatan |
|---|---|---|
| Header | `h1` + sapaan nama, tanggal (Asia/Jakarta), nama perumahan | Sapaan/nama perumahan muncul setelah profil termuat. `ketua_rt` tanpa peran seluruh-perumahan melihat catatan "dibatasi pada RT yang Anda pimpin". |
| Ringkasan (`StatGrid`, h2 tersembunyi) | Maks. 8 angka per peran (`selectKpis`): kepatuhan IPL + selisih bulan lalu, terkumpul vs target, total tunggakan, saldo kas, pembayaran/keluarga menunggu verifikasi, tiket terbuka, laporan baru, alarm panic aktif, tamu di dalam, security bertugas, draf pengumuman, kegiatan/rapat mendatang | Bendahara: keuangan. Sekretaris: komunitas. Koordinator security: keamanan. Gagal muat tampil "–" + teks, bukan nol. |
| Grafik (h2 tersembunyi, kartu h3) | Tren kepatuhan 12 bulan + terkumpul, kas masuk/keluar 6 bulan, status tagihan bulan ini, blok dengan rumah belum lunas terbanyak (5), penduduk per RT, kelompok usia (donat), laporan per status, tiket per status | Selalu `ChartCard` + `CHART_COLORS`: kalimat ringkasan, "Lihat sebagai tabel", pola isian selain warna, label sumbu 14px, label nilai langsung pada batang. Kartu grafik yang datanya tidak boleh dibaca peran itu tidak dirender. Skeleton saat memuat, tombol "Coba lagi" saat gagal, "Belum ada data." bila kosong. Dimuat malas (`React.lazy`, chunk `AdminDashboardCharts`) sehingga recharts di luar bundel awal. |
| Perlu tindakan (h2, kartu h3) | Antrean keluarga, pembayaran, pengeluaran, draf pengumuman dengan hitungan besar dan tombol aksi | Judul dan label tombol sama dengan sebelumnya (dipakai e2e). |
| Akses cepat (h2) | Hingga 8 ubin 2 kolom, tinggi ≥ 56px, ikon + label | Daftar prioritas tetap per peran (`QUICK_ACCESS_BY_ROLE`), disaring `filterNav` + penolakan halaman perumahan. |
| Pengumuman terbaru (`DataPanel`, h2) | 5 terbit terbaru: judul, kategori, tanggal relatif + absolut, penanda "Disematkan"; tombol "Buat pengumuman" untuk peran yang boleh membuat | |
| Agenda (`DataPanel`, h2) | 5 rapat/kegiatan terdekat (gabungan, urut waktu), + `MyMeetingActions` di bawah header | Kegiatan hanya untuk peran yang boleh membuka `/admin/kegiatan`. |

Tata letak: satu kolom di bawah `xl`; urutan HP: ringkasan, perlu tindakan, akses cepat, grafik, pengumuman, agenda. Di `xl`: grid 12 kolom, grafik 8 kolom di kiri (2 kartu per baris, tren selebar 2 kartu), kolom samping 4 kolom (antrean, akses cepat, kepatuhan, pengumuman, agenda). `DataPanel` menerima `headingId` agar panel menjadi landmark bernama. Data diambil paralel lewat TanStack Query (`staleTime` 60 dtk); satu RPC `get_admin_dashboard_summary` mengganti banyak hitungan per tabel.
