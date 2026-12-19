# 03 — Design System Mobile (Flutter)

Dokumen induk: [`docs/03-design-system.md`](../docs/03-design-system.md). Warna (sudah diverifikasi kontrasnya), tipografi, status → warna + ikon + label, microcopy, dan aturan WCAG 2.2 AA **sama**. Dokumen ini memetakan token ke Flutter dan menambahkan aturan khusus sentuhan, getar, dan TalkBack.

## 1. Token warna → `ColorScheme`

Satu sumber: `lib/app/theme/tokens.dart` berisi konstanta hex dari `docs/03` §2.1. Jangan menulis hex di widget.

| `ColorScheme` (terang) | Token | Hex |
|---|---|---|
| `primary` | `primary-600` | `#0B7A64` |
| `onPrimary` | putih | `#FFFFFF` |
| `primaryContainer` | `primary-50` | `#E8F5F1` |
| `onPrimaryContainer` | `primary-800` | `#064C3E` |
| `secondary` | `accent-600` | `#B4532A` |
| `secondaryContainer` / `onSecondaryContainer` | `accent-50` / `accent-700` | `#FBEFE8` / `#93401F` |
| `surface` | `neutral-0` | `#FFFFFF` |
| `surfaceContainerLowest` (latar halaman) | `bg` | `#FAF8F5` |
| `onSurface` | `neutral-900` | `#1C2421` |
| `onSurfaceVariant` (teks sekunder) | `neutral-600` | `#4F5B56` |
| `outline` (border kontrol) | `neutral-400` | `#7D8983` |
| `outlineVariant` (divider dekoratif) | `neutral-200` | `#D3D9D6` |
| `error` | `danger-600` | `#C62828` |

Warna semantik (success, warning, info, panic) ditaruh di `ThemeExtension<StatusColors>` dengan pasangan latar lembut + teks dari tabel "Semantik" `docs/03`. **Panic = `danger-600` + teks putih**, tidak boleh dipakai untuk hal lain.

Mode gelap memakai `docs/03` §2.2; **mode security bawaan gelap** (persona Pak Joko, shift malam). Ikuti tema sistem untuk peran lain, bisa diubah di Pengaturan.

Focus ring (navigasi keyboard/D-pad/Switch Access): `info-700 #1D5FA8`, 2 dp, via `FocusTheme`/`InkWell.focusColor` kustom.

## 2. Tipografi

Plus Jakarta Sans dibundel (`assets/fonts`, berat 400/500/600/700). Skala:

| Gaya | Ukuran/tinggi baris (sp) | Berat | Pakai |
|---|---|---|---|
| `displaySmall` | 28/36 | 700 | Nominal tagihan besar di beranda |
| `headlineSmall` | 22/28 | 700 | Judul layar |
| `titleMedium` | 18/24 | 600 | Judul kartu |
| `bodyLarge` | 16/24 | 400 | Teks utama (minimum isi) |
| `bodyMedium` | 14/20 | 400 | Teks sekunder |
| `labelLarge` | 16/20 | 600 | Tombol |
| `labelSmall` | 12/16 | 500 | Lencana (jangan untuk informasi penting) |

Angka uang dan jam memakai `FontFeature.tabularFigures()`.

**Skala teks:** hormati `MediaQuery.textScalerOf(context)` hingga **200%** (NFRM-05). Jangan memakai tinggi tetap pada kontainer teks; gunakan `Wrap`/`Flexible`; uji setiap layar pada 200%.

## 3. Ukuran, jarak, bentuk

- Grid 4 dp; jarak layar 16 dp (20 dp di ≥ 600 dp).
- Target sentuh **≥ 48×48 dp** (WCAG 2.5.8 dan Material); **≥ 56 dp untuk mode security**; tombol panic 72 dp.
- Radius: kartu 16, tombol 12, chip 999 (sama dengan HeroUI web).
- Elevasi rendah (0–2); pembeda utama adalah warna permukaan dan border, bukan bayangan.

## 4. Komponen (`lib/core/widgets`)

| Komponen | Isi |
|---|---|
| `SPButton` (primary/secondary/danger/ghost) | Material 3 `FilledButton`/`OutlinedButton` dengan token di atas; status loading (spinner + label tetap terbaca TalkBack: "Menyimpan…"); **tidak di-disable hanya karena form belum valid** (`docs/02` §6.2) |
| `SPCard` | permukaan putih, border `neutral-200`, radius 16 |
| `StatusBadge` | warna + **ikon** + label (tidak hanya warna), dari `docs/03` §2.4 |
| `Money` | `Rp 150.000`, tabular, `Semantics(label: '150 ribu rupiah')` |
| `DateText` | format id-ID + zona estate |
| `EmptyState`, `ErrorState` (tombol "Coba lagi"), `SkeletonList` | |
| `PanicButton` | tahan 3 s dengan progres melingkar + getar bertahap, alternatif ketuk → dialog; label "Tombol darurat. Tahan 3 detik, atau ketuk dua kali untuk konfirmasi" |
| `NotificationPermissionBanner` | muncul bila izin notifikasi ditolak atau kanal `panic_v1` dimatikan |
| `OfflineBanner` | "Anda sedang offline. Data terakhir ditampilkan." |

Navigasi: web memakai sidebar (D39); di HP memakai **`NavigationBar` bawah 4 item + "Lainnya"** untuk warga (Beranda, Tagihan, Tamu, Notifikasi, Lainnya) dan bilah atas dengan tombol Darurat merah di kanan. Mode security: 4 tab besar (Beranda, Scan, Tamu, Jadwal) + panic aktif sebagai banner merah penuh di atas. Menu tetap difilter klaim peran + penolakan halaman (D40, D43).

## 5. Getar & haptic di dalam aplikasi

Getar di notifikasi diatur kanal (dok 09). Di dalam aplikasi:

| Peristiwa | Umpan balik |
|---|---|
| Ketuk tombol biasa | tidak ada (Android memberi efek sentuh sistem bila pengguna mengaktifkan) |
| Salin nomor rekening / kode | `HapticFeedback.lightImpact()` + toast |
| Tahan tombol panic | `HapticFeedback.selectionClick()` tiap 1 detik, `heavyImpact()` saat terkirim |
| Scan QR berhasil | `HapticFeedback.mediumImpact()` + bunyi pendek; gagal: `heavyImpact()` dua kali berjarak 120 ms |
| Alarm panic diterima saat layar terbuka | tetap ditampilkan sebagai notifikasi kanal `panic_v1` (pola getar kanal, berulang sampai disentuh) |

Hormati pengaturan sistem: `HapticFeedback` otomatis mengikuti pengaturan "Getaran & haptic" pengguna. Pola getar panjang hanya lewat kanal notifikasi, bukan dibuat sendiri di Dart (tidak perlu paket getar tambahan). Animasi mengikuti `MediaQuery.disableAnimations`.

## 6. Aksesibilitas (cermin `docs/03` §9)

- Setiap ikon-saja punya `Semantics(label)` atau `tooltip`; gambar dekoratif `excludeSemantics`.
- Urutan fokus mengikuti urutan visual; dialog memerangkap fokus dan mengembalikannya saat ditutup.
- Status dinamis diumumkan: `SemanticsService.announce('Sinyal terkirim. Menunggu respons security.', TextDirection.ltr)` (cermin AC07.4).
- Gerakan tahan/geser selalu punya alternatif satu ketukan (WCAG 2.5.1/2.5.7).
- Kontras: semua pasangan warna diambil dari tabel yang sudah diverifikasi; jangan membuat pasangan baru tanpa mengukur.
- Animasi mengikuti `MediaQuery.disableAnimations`.
- Uji manual TalkBack per fase (checklist `docs/03` §9.3), hasil di `docs/a11y-audit.md` bagian Mobile.

## 7. Ikon & merek

- Ikon set **Lucide** (`lucide_icons_flutter`), sama dengan web; **tanpa emoji** (D37). Judul notifikasi darurat di server saat ini memakai emoji `🚨` (`docs/07` §5); untuk Android teks judul tetap dikirim apa adanya, tetapi ikon kecil notifikasi memakai `ic_stat_satupagar` (siluet pagar putih, D35).
- Ikon peluncur adaptif dari aset `scripts/generate-brand-assets.mjs` (foreground pagar + latar gradasi hijau); ikon notifikasi monokrom 24 dp.
- Splash: `bg #FAF8F5` + logo, Android 12 SplashScreen API.
