# Changelog Dokumen Mobile

Format: tanggal · dokumen · ringkasan · alasan · oleh. Terbaru di atas.

## 2026-12-19 — Set dokumen mobile pertama (M01–M14)
- Semua file `docs-mobile/` · Rencana aplikasi Android Flutter yang memakai backend Supabase yang sama dengan web, plus Worker TypeScript `satupagar-edge` di Cloudflare (`workers/edge`) untuk konfigurasi aplikasi dan push uji. Pengguna.
- Konflik dengan `docs/` yang dicatat:
  - `docs/README.md` D11 dan `docs/02-arsitektur.md` §8 (APK Capacitor) digantikan M01 untuk APK; web tidak berubah. Dicatat sebagai D69 di `docs/README.md`.
  - `docs/02-arsitektur.md` §8 tabel kanal (tagihan & info tanpa getar) digantikan M06: semua kanal bergetar, ID kanal berversi (`*_v1`).
  - `docs/08-roadmap-tasks.md` T2.02 dan bagian native T2.09/T2.12 digantikan tugas `TM*` di `08-roadmap-mobile.md`.
- Backend edge awalnya dirancang dengan Go (WebAssembly lewat `syumai/workers-go`), lalu diganti TypeScript atas permintaan pengguna karena referensi Go di Cloudflare Workers sedikit (M03).
