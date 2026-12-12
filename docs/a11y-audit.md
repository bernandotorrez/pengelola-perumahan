# Audit Aksesibilitas (WCAG 2.2 AA) — bagian otomatis

Tanggal: 2026-12-13 · Cakupan: T4.09 bagian otomatis · Status audit manual: **belum dikerjakan** (butuh NVDA dan TalkBack pada perangkat nyata).

## Metode
`e2e/a11y-sweep.spec.ts` membuka setiap rute statis dan menjalankan `@axe-core/playwright` dengan tag `wcag2a, wcag2aa, wcag21aa, wcag22aa` pada dua lebar layar (1366 px dan 390 px), setelah data selesai dimuat:

| Area | Rute | Akun uji |
|---|---|---|
| Publik | 5 (`/masuk`, `/daftar`, `/lupa-sandi`, kebijakan, syarat) | — |
| Warga | 26 | `warga.c12@kir2.test` |
| Security | 6 | `security1@kir2.test` |
| Pengurus | 31 | `super_admin@kir2.test` (MFA) |

Total 68 rute × 2 lebar = 136 pemeriksaan. Jalankan ulang: `A11Y_REPORT=/tmp/a11y.json pnpm exec playwright test e2e/a11y-sweep.spec.ts --project=chromium` (butuh Supabase lokal dan Edge Function menyala; `A11Y_ONLY=<regex>` membatasi rute).

## Hasil
**0 pelanggaran** (semua tingkat: kritis, serius, sedang, ringan) pada putaran terakhir.

Temuan yang diperbaiki selama audit:

| Temuan | Kriteria | Perbaikan |
|---|---|---|
| Tab Semua/Belum dibaca di Notifikasi menunjuk panel yang tidak ada (`aria-controls` rusak) | 4.1.2 | Daftar dibungkus `TabsContent` |
| Pemilih (Select) di dalam `FormField` tidak punya nama aksesibel di `/tagihan/bayar` dan `/admin/kas` | 1.3.1, 4.1.2 | `Select` meneruskan `id` dan `aria-*` dari `FormField` ke pemicunya |
| Area tabel yang bisa digulir tidak dapat dijangkau keyboard (beberapa halaman, termasuk Laporan Keuangan di HP) | 2.1.1 | Pembungkus tabel memakai `scrollRegionProps` (region berlabel, `tabIndex=0`) |
| Dialog Hapus Akun tidak mengembalikan fokus ke tombol pemicunya | 2.4.3 | `onCloseAutoFocus` memfokuskan tombol |
| Warna tombol saat disorot mouse terlalu terang (kontras < 4.5:1) | 1.4.3 | `--accent-hover` memakai token hover gelap |
| Item sidebar sempat dibaca axe saat transisi warna | 1.4.3 | Transisi warna dihapus pada item navigasi |

## Yang belum dicakup axe (wajib manual, checklist `03-design-system.md` §9.3)
- [ ] Alur kritis hanya dengan keyboard: daftar, bayar, verifikasi, panic, tamu, voting.
- [ ] NVDA + Chrome (desktop) dan TalkBack (APK/Chrome Android) pada alur kritis, termasuk pengumuman `aria-live` panic dan hasil pindai QR.
- [ ] Zoom 200%, lebar 320 px, Mode Teks Besar 125% (sebagian sudah otomatis di `e2e/reflow.spec.ts`).
- [ ] Mode gelap di semua layar (otomatis hanya untuk rute di `reflow.spec.ts` dan `dev/ui`).
- [ ] `prefers-reduced-motion` pada layar darurat.
- [ ] Uji dengan 3 warga lansia (55+) untuk bayar IPL dan panic (T1.32).
- Hal yang tidak dapat dideteksi mesin: urutan baca yang masuk akal, kejelasan teks alternatif foto, dan pesan kesalahan yang mudah dipahami.
