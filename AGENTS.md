# AGENTS.md — Panduan untuk AI Agent

Proyek: **SatuPagar** (dulu nama kerja *Warga KIR*) — aplikasi pengelola perumahan KIR 2 (web/PWA + APK Android; web lebih dulu, D38).
Sumber kebenaran: folder [`docs/`](docs/README.md). **Baca `docs/README.md` lebih dulu.**

## Urutan membaca
1. `docs/README.md` — ringkasan, aturan wajib, glosarium, log keputusan.
2. Dokumen sesuai tugas: PRD `01`, arsitektur `02`, design system `03`, skema `04`, keamanan `05`, alur `06`, API `07`, roadmap `08`.
3. Rencana implementasi fase berjalan: `docs/superpowers/plans/`.

## Prioritas saat dokumen bertentangan
`05-security` > `04-database-schema` > `01-prd` > `07-api-backend` > `06-alur-sistem` > `03-design-system` > `02-arsitektur` > `08-roadmap-tasks`.
Catat konflik di `docs/CHANGELOG-DOCS.md` dan perbaiki dokumen yang kalah dalam PR yang sama.

## Aturan wajib (ringkas — versi lengkap `docs/README.md` §3)
1. Ikuti keputusan di dokumen; jangan berimprovisasi pada hal yang sudah diputuskan.
2. 🔒 Setiap tabel `public` RLS enabled + policy sesuai `05` §4 + test pgTAP.
3. 🔒 `service_role` key tidak pernah ada di frontend/repo.
4. 🔒 Setiap baris domain punya `estate_id`; semua query/policy memfilternya.
5. 🔒 NIK/No. KK hanya lewat RPC identitas; tidak pernah di log, URL, Sentry, cache.
6. Uang = `bigint` rupiah.
7. Waktu = `timestamptz` UTC, tampil `Asia/Jakarta`.
8. Data keuangan tidak pernah di-DELETE (void + alasan).
9. UI bahasa Indonesia lewat i18n; kode & commit bahasa Inggris. UI memakai HeroUI + ikon CSS dari `@/components/icons` (tanpa emoji, D36–D37).
10. WCAG 2.2 AA: axe 0 pelanggaran serius/kritis + checklist `03` §9.
11. Satu tugas = satu PR kecil, judul diawali ID tugas (`[T1.07] …`).
12. Dependensi hanya dari `02` §3 kecuali alasannya dicatat di PR.
13. Generate ulang tipe Supabase setiap migration berubah.

## Hal yang TIDAK boleh dilakukan agent
- Membuat akun layanan pihak ketiga, menyetujui syarat layanan, atau memasukkan kredensial produksi (lihat `docs/runbooks/setup-lingkungan.md`, langkah 👤).
- Menjalankan migration ke staging/produksi di luar workflow CI.
- Memakai data warga asli di lingkungan lokal/staging.
- Mengubah atau menghapus migration yang sudah di-commit.

## Perintah
| Tujuan | Perintah |
|---|---|
| Dev server | `pnpm dev` |
| Lint & tipe | `pnpm lint && pnpm typecheck` |
| Unit/komponen | `pnpm test` |
| Database lokal | `supabase start && supabase db reset` |
| Test RLS/RPC | `supabase test db` |
| Tipe Supabase | `pnpm gen:types` |
| E2E + axe | `pnpm test:e2e` |

## Definition of Done
Lihat `docs/08-roadmap-tasks.md` §2.
