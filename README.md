# SatuPagar — Aplikasi Pengelola Perumahan

Aplikasi web/PWA + APK Android untuk administrasi digital Perumahan KIR 2 (±500 rumah, per RT dan blok): data warga & keluarga, E-IPL dan keuangan bendahara, panic button, tamu QR, voting, laporan warga, dan lainnya.

**Status:** tahap perencanaan. Belum ada kode; baru dokumen.

## Teknologi
React + TanStack (Router, Query) + Tailwind v4 + HeroUI · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions) · Capacitor (APK Android) · Firebase Cloud Messaging.

## Dokumen
Mulai dari [`docs/README.md`](docs/README.md).

| Dokumen | Isi |
|---|---|
| [PRD](docs/01-prd.md) | Tujuan, peran, 20 fitur, kebutuhan non-fungsional |
| [Arsitektur](docs/02-arsitektur.md) | Stack, struktur folder, konvensi, testing, CI/CD |
| [Design system](docs/03-design-system.md) | Warna, tipografi, komponen, sketsa layar, WCAG 2.2 AA |
| [Skema database](docs/04-database-schema.md) | Tabel, indeks, view, trigger |
| [Keamanan](docs/05-security.md) | RLS, enkripsi NIK, voting rahasia, UU PDP |
| [Alur sistem](docs/06-alur-sistem.md) | Diagram alur dan state machine |
| [API & backend](docs/07-api-backend.md) | RPC, Edge Functions, cron, notifikasi |
| [Roadmap & tugas](docs/08-roadmap-tasks.md) | Fase 0–5 dan daftar tugas |
| [Rencana Fase 0](docs/superpowers/plans/2026-12-10-fase-0-fondasi.md) | Rencana implementasi rinci |
| [Runbooks](docs/runbooks/) | Prosedur operasional |
| [Template legal](docs/legal/) | Kebijakan Privasi dan Syarat Penggunaan |

Aturan untuk AI Agent: [`AGENTS.md`](AGENTS.md).
