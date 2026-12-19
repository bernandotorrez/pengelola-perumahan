# 08 — Roadmap & Daftar Tugas

## 1. Ringkasan Fase

| Fase | Tema | Fitur (nomor permintaan) | Hasil yang bisa dipakai | Perkiraan* |
|---|---|---|---|---|
| **0** | Fondasi | F00 (sebagian), F11 (web/PWA) | Repo, CI, Supabase, auth, design system, shell aplikasi | 2–3 minggu |
| **1** | Administrasi inti | F01, F19, F08, F12 (tanpa gateway), F02, F13, F00 sisa | **Go-live**: data warga, pengumuman, IPL digital, kas, kepatuhan | 5–7 minggu |
| **2** | Keamanan | F11 (APK), F07, F09, F14, F05 | APK Android, push, panic, jadwal security, tamu QR, CCTV | 5–6 minggu |
| **3** | Komunitas | F03, F04, F06, F10, F17, F20 | Laporan warga, pinjam aset, UMKM, rapat, kegiatan, voting | 5–6 minggu |
| **4** | Operasional & tata kelola | F15, F16, F18, audit, PDP tools | Maintenance, vendor, dokumen lengkap, audit, ekspor data pribadi | 3–4 minggu |
| **5** | Opsional | F12 gateway, F05 live, WhatsApp, iOS? | Bayar online, CCTV dalam app, notifikasi WA | sesuai keputusan |

\* Perkiraan untuk 1 developer + AI Agent; hanya panduan urutan, bukan komitmen.

**Urutan go-live yang disarankan:** akhir Fase 1 → **pilot 1 RT** (2 minggu, termasuk ≥ 3 warga lansia) → perbaikan → seluruh perumahan. Fase 2 dimulai paralel dengan pilot.

## 2. Aturan Tugas untuk AI Agent

- Ambil tugas berurutan sesuai dependensi (`Dep`). Tugas tanpa dependensi yang saling terkait boleh paralel.
- **Definition of Done (DoD) umum** — berlaku untuk setiap tugas, ditambah AC spesifik:
  1. Kode + migration + test lulus di CI (lint, typecheck, unit, pgTAP, E2E terkait, axe).
  2. RLS/RPC sesuai `05-security.md`; checklist keamanan §11 dicentang di PR.
  3. UI sesuai `03-design-system.md`; checklist a11y relevan dicentang; teks via i18n.
  4. Tipe Supabase di-generate ulang bila skema berubah.
  5. Dokumen di `docs/` diperbarui bila ada keputusan baru (catat di `docs/CHANGELOG-DOCS.md`).
- Ukuran: **S** ≤ ½ hari, **M** 1–2 hari, **L** 3–5 hari (pecah jika > L).

## 3. Fase 0 — Fondasi

| ID | Tugas | Dep | Ukuran | Hasil & AC spesifik |
|---|---|---|---|---|
| T0.01 | Inisialisasi repo: Vite + React + TS strict, ESLint/Prettier, struktur folder `02` §4, `AGENTS.md` | — | S | `pnpm dev` jalan; lint & typecheck bersih |
| T0.02 | Tailwind v4 + token `03` §2 (`tokens.css`, terang/gelap) + font Plus Jakarta Sans self-host | T0.01 | M | Halaman `/dev/ui` menampilkan palet; uji kontras otomatis sederhana (skrip membandingkan pasangan token) |
| T0.03 | Komponen dasar shadcn disesuaikan: Button, Input, Textarea, Select, Combobox, Checkbox, Radio, Switch, Dialog/Sheet, Toast, Alert, Card, StatusBadge, Skeleton, EmptyState, Tabs, Tooltip, DatePicker, FileUpload, MoneyInput, PhoneInput | T0.02 | L | Semua state di `/dev/ui`; axe 0 pelanggaran; keyboard ok |
| T0.04 | Layout: AppShell warga (BottomNav dengan slot Darurat), Admin (Sidebar), Security; PageHeader; skip link; focus ke h1 saat navigasi; `document.title` | T0.03 | M | Uji keyboard & 320px reflow |
| T0.05 | TanStack Router (file-based) + Query provider + error boundary + route guard kerangka (`_warga`, `_admin`, `_security`) | T0.01 | M | Rute peta `02` §5 terdaftar (halaman placeholder) |
| T0.06 | i18n (`id.json`), util format (`formatRupiah`, tanggal Asia/Jakarta), `AppError` + pemetaan error | T0.05 | S | Unit test util |
| T0.07 | Supabase lokal: `config.toml`, extensions, schema `private`, enum (`04` §2–3), tabel inti `04` §4–5 + trigger fill | T0.01 | L | `supabase db reset` sukses |
| T0.08 | Helper RLS (`05` §3.2), Custom Access Token Hook, RLS tabel inti, grant/revoke kolom NIK | T0.07 | L | pgTAP: warga tidak lihat unit lain; ketua_rt tidak lihat RT lain; lintas estate ditolak |
| T0.09 | Harness test: pgTAP helpers (`tests.create_user`, `authenticate_as`), Vitest + Testing Library + MSW, Playwright + axe, seed dev (1 estate, 3 RT, 6 blok, 60 rumah, akun setiap peran) | T0.07 | M | Contoh test hijau di semua lapisan |
| T0.10 | CI GitHub Actions (`02` §11) + gitleaks + Dependabot | T0.09 | M | PR menjalankan pipeline penuh |
| T0.11 | Auth UI: daftar (dengan persetujuan privasi), masuk, lupa/atur sandi, konfirmasi email, keluar; templat email Indonesia | T0.05, T0.08 | M | E2E daftar→login |
| T0.12 | MFA TOTP: setup, verifikasi, guard `aal2` untuk `/admin` | T0.11 | M | E2E: pengurus tanpa MFA diarahkan ke setup |
| T0.13 | PWA (`vite-plugin-pwa`), manifest, ikon, prompt update | T0.04 | S | Lighthouse PWA installable |
| T0.14 | Proyek Supabase staging + Cloudflare Pages staging + Sentry | T0.10 | S | Deploy otomatis dari `main` |
| T0.15 | Pengaturan tema & Mode Teks Besar (Akun → Tampilan) | T0.04 | S | Layout utuh pada 125% & 200% zoom |

## 4. Fase 1 — Administrasi Inti (Go-live)

### 4.1 Struktur & Warga (F00, F01, F19)
| ID | Tugas | Dep | Ukuran | AC spesifik |
|---|---|---|---|---|
| T1.01 | Admin struktur: CRUD RT, blok, rumah; impor CSV rumah (`scripts/import-units.ts` + UI unggah CSV dengan pratinjau & validasi) | T0.08 | L | 500 rumah terimpor < 30 detik; label unik; error baris ditampilkan |
| T1.02 | Kode undangan rumah: generate (tampil sekali, cetak lembar kode per blok PDF), Edge Fn `invite-redeem` + rate limit | T1.01 | M | AC00.1, AC00.2 |
| T1.03 | `submit_household` + UI wizard data KK (kepala KK, anggota, hubungan, status tinggal) | T1.02 | L | Validasi zod sama dengan RPC; draf tersimpan lokal |
| T1.04 | Enkripsi NIK/KK: Vault secret, `set_resident_identity`, `reveal_resident_identity`, `sensitive_access_logs`, NIKInput, masking, dukungan rotasi kunci (`identity_key_version`, `identity_maintenance`, `private.reencrypt_identities` — `runbooks/rotasi-kunci.md`) | T1.03 | L | AC01.2, AC01.3; pgTAP: kolom enc tidak bisa di-SELECT oleh authenticated |
| T1.05 | Verifikasi KK oleh Ketua RT: antrean, detail, setujui/tolak, ganti KK lama (BR00.3) | T1.03 | M | Notifikasi in-app ke pengaju |
| T1.06 | Halaman Keluarga (warga): lihat/edit anggota, undang anggota (`create_household_invite`, `accept_household_invite`), pindah | T1.05 | L | Anggota via undangan aktif tanpa verifikasi |
| T1.07 | Admin daftar warga: filter RT/blok/status, cari (trgm), detail KK, ekspor Excel tanpa NIK | T1.05 | M | Daftar 2.500 baris tetap mulus (virtualisasi) |
| T1.08 | Pemilik rumah non-penghuni (`unit_owners`) + `billing_party` per rumah | T1.01 | M | Pemilik dengan akun melihat tagihan rumahnya |
| T1.09 | Statistik kependudukan `get_population_stats` + halaman `/admin/statistik` (kartu + grafik + tabel) + ringkasan agregat untuk warga | T1.05 | M | Angka cocok dengan seed (test) |
| T1.10 | Pusat notifikasi in-app (tabel, lonceng, tandai dibaca, preferensi) + Realtime channel user | T0.08 | M | Badge real-time |

### 4.2 Pengumuman (F08)
| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| T1.11 | Tabel + RLS + `in_audience`, editor Markdown (toolbar sederhana) + lampiran, audiens, jadwal, pin, draf | T1.10 | L | Ketua RT hanya bisa memilih RT-nya |
| T1.12 | Feed pengumuman warga + detail + tandai dibaca + statistik baca untuk penulis; cron publish | T1.11 | M | Sanitasi markdown teruji (XSS test) |

### 4.3 E-IPL & Keuangan (F12, F02, F13)
| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| T1.13 | Tabel keuangan (`04` §7) + RLS + trigger (prevent_delete, closed_period_guard, receipts_immutable, audit) + kategori seed | T0.08 | L | pgTAP lengkap per peran |
| T1.14 | Kas & rekening: CRUD cash_accounts, rekening tujuan pembayaran, saldo (`v_cash_balances`) | T1.13 | M | |
| T1.15 | Tarif IPL (`set_billing_rate`, kini `set_billing_rates` per komponen, D45) + `generate_monthly_bills` + cron (UTC→WIB) + `job_runs` | T1.13 | M | AC12.1 (idempoten) |
| T1.16 | Halaman Tagihan warga: daftar, status, detail, riwayat, saldo deposit | T1.15 | M | |
| T1.17 | Alur bayar 3 langkah + unggah bukti (kompres, storage policy) + `submit_payment` + `cancel_payment` + bayar di muka (`create_advance_bills`) | T1.16 | L | AC12.2; E2E lansia-friendly (keyboard & 125% teks) |
| T1.18 | Antrean verifikasi bendahara (layout `03` §7.3) + `approve_payment` / `reject_payment` + alokasi manual + kelebihan → deposit + pintasan keyboard | T1.17 | L | AC12.3; self-review ditolak |
| T1.19 | Kuitansi: `receipts`, penomoran, PDF klien (react-pdf), QR verifikasi + Edge Fn `receipt-verify-public` + halaman publik | T1.18 | M | AC12.4 |
| T1.20 | Pembayaran tunai, pembebasan (dua langkah), pembatalan tagihan, iuran insidental (levies) | T1.18 | M | |
| T1.21 | Transaksi kas manual (in/out, nota), persetujuan pengeluaran ≥ ambang, void, transfer antar kas | T1.14 | M | AC02.1 |
| T1.22 | Laporan bendahara (5 laporan PRD F02) PDF & Excel + tutup buku (`preview/close_finance_period`) + simpan ke dokumen (tabel `documents` minimal + bucket + folder sistem) | T1.21 | L | AC02.2, AC02.3 |
| T1.23 | Ringkasan kas untuk warga (`get_cash_summary`) | T1.21 | S | Tidak menampilkan nama pembayar |
| T1.24 | Dasbor kepatuhan (`get_compliance_dashboard`, `get_arrears`, heatmap bertekst, tabel alternatif grafik, kirim pengingat) | T1.18 | L | Angka sesuai seed; axe lulus untuk grafik |
| T1.25 | Pengingat tagihan otomatis (cron `billing_reminders`, notifikasi in-app) | T1.15, T1.10 | S | |

### 4.4 Beranda, Akun, Go-live
| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| T1.26 | Beranda warga (`03` §7.1) dengan data nyata (tagihan, pengumuman); slot panic menampilkan "Segera hadir" + nomor pos | T1.16, T1.12 | M | |
| T1.27 | Dasbor pengurus `/admin` (KPI ringkas per peran, antrean: verifikasi KK, pembayaran, persetujuan) | T1.24 | M | |
| T1.28 | Akun: profil, keamanan (ubah sandi, MFA), privasi (kebijakan, unduh data — boleh menyusul di Fase 4), tampilan | T0.15 | M | |
| T1.29 | Manajemen peran (`grant_role`/`revoke_role`, `/admin/pengaturan/peran`), **undangan staf non-warga** (Edge Fn `invite-staff`), pengaturan perumahan | T0.12 | M | Tidak bisa mencabut super_admin terakhir |
| T1.30 | Halaman Kebijakan Privasi & Syarat (teks dari `docs/legal/*` setelah ditinjau pengurus) | — | S | |
| T1.31 | Produksi: proyek Supabase Pro (Singapore), PITR/backup, domain, SMTP, Vault keys, seed produksi, bootstrap super_admin | T1.* | M | Uji restore backup |
| T1.32 | UAT & pilot 1 RT: skrip uji, sesi dengan 3 lansia, SUS kuesioner, materi panduan (PDF bergambar + video pendek) | T1.31 | M | SUS ≥ 70 di pilot; temuan kritis diperbaiki |
| T1.33 | Pengurus mendaftarkan akun warga (D63): `/admin/warga/daftarkan`, RPC `prepare/finish_resident_registration`, `reissue_resident_activation`, Edge Fn `register-resident` + `resident-activate`, halaman `/aktivasi`, tombol WhatsApp `wa.me` | T1.05, T1.29 | M | pgTAP peran/aal2/kedaluwarsa/sekali pakai; token tidak di log/Sentry/cache |
| T1.34 | Cicilan IPL: skema `bills.paid_amount`, `bill_installment_plans`, pengaturan perumahan (D60) | T1.20 | M | pgTAP 122: RLS, constraint, sinkron paid_amount |
| T1.35 | Cicilan IPL: RPC (`submit_payment`/`approve_payment`/`record_cash_payment` dengan alokasi, void, saldo) dan laporan (kepatuhan, tunggakan, komponen, `list_installment_overview`) | T1.34 | L | pgTAP 123–124; suite lama tidak berubah |
| T1.36 | Cicilan IPL: UI warga (pemilih cicilan, progres, badge Dicicil) | T1.35 | M | Vitest; lunas, cicilan, dan minimum tervalidasi |
| T1.37 | Cicilan IPL: UI bendahara (pemilih bulan, dialog tunai, pengaturan, halaman Cicilan IPL) | T1.35 | M | Vitest; menu-access |
| T1.38 | Cicilan IPL: dokumen, e2e `installments.spec.ts`, axe | T1.36, T1.37 | S | e2e hijau; axe 0 pelanggaran |

## 5. Fase 2 — Keamanan

> **D69:** T2.02 (Capacitor produksi) dan bagian native T2.09/T2.12 digantikan tugas aplikasi Flutter `TM*` di [`docs-mobile/08-roadmap-mobile.md`](../docs-mobile/08-roadmap-mobile.md). Bagian web dari tugas Fase 2 tidak berubah.

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| T2.01 | **Spike** APK: Capacitor Android, FCM, kanal `panic` dengan suara alarm, full-screen intent, uji Android 10/13/14/15, kebijakan Play Store vs sideload → tulis `docs/spikes/T2.01-panic-alarm.md` | T0.13 | M | Keputusan distribusi tercatat |
| T2.02 | Capacitor produksi: build release, signing, flavor staging/prod, deep link, splash, status bar, versi minimum (`app_config`) | T2.01 | M | APK terpasang & login |
| T2.03 | Push: `device_tokens`, registrasi (APK + web push), Edge Fn `send-push`, trigger `notify_push`, preferensi | T2.02, T1.10 | L | Notifikasi tagihan & pengumuman masuk ke HP |
| T2.04 | Jadwal security: pos, templat shift, grid jadwal bulanan, salin jadwal, deteksi konflik (exclusion), `v_security_on_duty` + RPC `get_on_duty_security` | T0.08 | L | Tumpang tindih ditolak dengan pesan jelas |
| T2.05 | Mode security `/security`: beranda, absen mulai/selesai (selfie+GPS), tukar shift, rekap bulanan (Excel) | T2.04 | L | Tombol ≥ 56px, tema gelap default |
| T2.06 | Panic DB: tabel, RLS, `trigger_panic`, `set_panic_type`, `cancel_panic`, `acknowledge_panic`, `resolve_panic`, rate limit, trigger dispatch | T2.04 | L | pgTAP: ack pertama menang; rate limit |
| T2.07 | Edge Fn `panic-dispatch` + `get_panic_dispatch_targets` + cron `panic_watchdog` (neighbors, escalation, resend) | T2.06, T2.03 | L | AC07.2, AC07.3 (test integrasi dengan jam tiruan) |
| T2.08 | UI panic warga: tombol nav, layar tahan 3 dtk + alternatif konfirmasi, pilih jenis, batal, status real-time, telepon pos, mode offline | T2.06 | L | AC07.4; reduced-motion |
| T2.09 | UI alarm security (native full-screen + layar `/security/panic/$id`): denah blok, telepon, "Saya menuju lokasi", selesai/alarm palsu | T2.07, T2.01 | L | AC07.1 diukur di perangkat nyata (catat hasil) |
| T2.10 | Riwayat & laporan panic untuk pengurus (`/admin/panic`), notifikasi alarm palsu berulang | T2.06 | S | |
| T2.11 | Tamu: `visitor_passes`, `create_visitor_pass`, share WhatsApp, halaman publik `/g/$token` + Edge Fn | T0.08 | M | Token tak tertebak; halaman publik tanpa data pribadi berlebih |
| T2.12 | Scanner QR (APK MLKit, web ZXing) + `visitor_check_in`/`check_out` + daftar tamu di dalam | T2.11, T2.05 | M | Alternatif input kode manual |
| T2.13 | Tamu tanpa QR + kurir cepat + izin tuan rumah real-time + batas waktu + keputusan security | T2.12, T2.03 | L | |
| T2.14 | Watchlist + riwayat tamu (warga & pengurus) + retensi | T2.13 | S | |
| T2.15 | CCTV: CRUD kamera (admin), daftar warga (RPC `list_cameras`), buka Hik-Connect (deep link/intent/fallback toko), panduan pertama kali | T0.08 | M | Kamera internal tidak terlihat warga (pgTAP) |
| T2.16 | Beranda: "Security bertugas", tombol panic aktif, banner "Pasang APK" di web | T2.08 | S | |

## 6. Fase 3 — Komunitas

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| T3.01 | Laporan warga: buat (foto ≤5, kategori, visibilitas), daftar milik saya & sekitar, detail + timeline + komentar | T1.10 | L | Kategori ketertiban/kebisingan selalu privat |
| T3.02 | Admin laporan: antrean per RT/kategori, ubah status, assign, komentar internal, rating | T3.01 | M | |
| T3.03 | Aset: katalog (foto, jumlah, aturan), tambah, ubah, dan nonaktifkan oleh admin | T0.08 | M | |
| T3.04 | Peminjaman: `request_asset_loan` (lock, overlap gist), kalender ketersediaan, persetujuan, serah-terima, pengembalian, overdue cron, tagihan sewa | T3.03, T1.15, T3.06 (tautan kegiatan) | L | AC F04 (50 kursi) |
| T3.05 | UMKM: daftar usaha & produk (pemilik), moderasi, direktori dengan cari & filter, tombol WhatsApp | T0.08 | L | |
| T3.06 | Kegiatan warga: CRUD, poster, audiens, RSVP, kapasitas, kalender bulanan, unduh .ics, seri berulang + cron | T1.10 | L | |
| T3.07 | Rapat pengurus: undangan, agenda, RSVP, pengingat, notulen + keputusan + tindak lanjut, publikasi PDF ke dokumen | T3.06, T1.22 | L | |
| T3.08 | Voting DB: polls, options, eligible snapshot, `cast_vote` + buffer + flush cron, `get_poll_results` (syarat tampil), open/close cron | T1.05 | L | pgTAP: ballots tak terbaca siapa pun; suara ganda ditolak; hasil < 3 suara disembunyikan |
| T3.09 | Voting UI: daftar, detail, pilih + konfirmasi, hasil (grafik + tabel), partisipasi & kuorum, diskusi (komentar, balas, laporkan, moderasi) | T3.08 | L | 3.3.4 pencegahan error dipenuhi |
| T3.10 | Delegasi hak suara (kepala KK → anggota dewasa) + pengaturan `voting_right` | T3.08 | S | |

## 7. Fase 4 — Operasional & Tata Kelola

| ID | Tugas | Dep | Ukuran | AC |
|---|---|---|---|---|
| T4.01 | Fasilitas: CRUD, kondisi, foto, lokasi | T0.08 | M | |
| T4.02 | Tiket maintenance: dari laporan/manual, status + timeline, foto sebelum/sesudah, biaya → transaksi kas | T4.01, T3.02, T1.21 | L | Status laporan tertaut ikut berubah |
| T4.03 | Perawatan rutin + cron tiket | T4.02 | M | |
| T4.04 | Vendor: CRUD, rekening tersamar, kontrak + pengingat, penilaian, riwayat pembayaran | T4.02 | L | |
| T4.05 | Dokumen lengkap: folder, unggah, versi, akses (residents/board/restricted), cari full-text, pratinjau, signed URL | T1.22 | L | Dokumen restricted tidak terlihat peran lain (pgTAP + storage) |
| T4.06 | Audit UI `/admin/audit` + peringatan anomali (`05` §10) | T1.13 | M | |
| T4.07 | PDP tools: unduh data saya (`export-my-data`), hapus akun (`delete-my-account`), cron retensi data | T1.28 | M | Data terhapus/teranonim sesuai tabel retensi |
| T4.08 | Uji coba runbook `docs/runbooks/*` (simulasi insiden, uji restore, rotasi kunci di staging) dan perbarui berdasarkan hasilnya | — | S | Catatan simulasi tersimpan |
| T4.09 | Audit aksesibilitas menyeluruh (manual NVDA/TalkBack) + perbaikan | semua | M | Laporan audit di `docs/a11y-audit.md` |
| T4.10 | Uji beban ringan: 2.500 notifikasi fan-out, 500 tagihan, dasbor kepatuhan 5 tahun data sintetis | semua | S | NFR-02 terpenuhi |

## 8. Fase 5 — Opsional (diputuskan pengurus)

| ID | Tugas | Catatan |
|---|---|---|
| T5.01 | Payment gateway (Midtrans/Xendit): pilih provider, `create-gateway-invoice`, `payment-webhook`, rekonsiliasi, biaya admin | Butuh badan hukum/rekening paguyuban untuk merchant |
| T5.02 | CCTV live: server go2rtc/MediaMTX di pos (mini PC), `stream_url`, pemutar HLS/WebRTC, kontrol akses token | Butuh upload internet ≥ 2 Mbps/kamera |
| T5.03 | Notifikasi WhatsApp (WhatsApp Business API via provider) untuk tagihan & tamu; OTP WhatsApp login | Biaya per pesan |
| T5.04 | Console multi-perumahan (super-admin platform, onboarding estate baru) | Backend selesai (D41/D42): `platform_admins`, RPC `platform_*`, Edge Function `platform-invite-admin`, subdomain per perumahan, isolasi cron; UI konsol `/platform` dan routing subdomain menyusul. Runbook: `runbooks/setup-lingkungan.md` bagian E |
| T5.05 | Integrasi gerbang otomatis / ANPR | Studi kelayakan |
| T5.06 | Batas jumlah rumah per paket harga (D64): `estates.max_homes`, trigger pada `units`, `get_estate_plan`, `platform_set_estate_plan`, kuota di Struktur & Rumah, kolom dan dialog paket di konsol platform | Selesai: tes pgTAP 150 |

## 9. Matriks Ketergantungan Kritis

```mermaid
flowchart LR
  T0.07 --> T0.08 --> T1.01 --> T1.02 --> T1.03 --> T1.05
  T0.08 --> T1.13 --> T1.15 --> T1.17 --> T1.18 --> T1.24
  T1.05 --> T3.08
  T0.13 --> T2.01 --> T2.02 --> T2.03 --> T2.07
  T2.04 --> T2.06 --> T2.07 --> T2.09
  T1.10 --> T2.03
  T1.18 --> T1.19
  T1.21 --> T1.22 --> T4.05
```

## 10. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Kebijakan Play Store membatasi full-screen intent | Alarm security kurang menonjol | Spike T2.01 lebih awal; fallback sideload APK untuk security; kanal notifikasi MAX + suara alarm tetap berfungsi |
| Warga lansia enggan beralih dari WhatsApp | Adopsi rendah | Pilot dengan lansia, panduan bergambar, bendahara tetap bisa catat tunai, kode undangan dicetak per rumah |
| Bendahara kewalahan antrean awal | Verifikasi lambat | Pintasan keyboard, filter antrean per RT, tambah orang kedua berperan bendahara |
| HP security mati/baterai dioptimasi | Alarm tak sampai | Onboarding izin baterai, eskalasi 60 dtk, resend, checklist awal shift "uji alarm" |
| Kebocoran kunci Vault | NIK terbuka | Akses dashboard Supabase ≤ 2 orang + MFA, runbook rotasi kunci (re-enkripsi) |
| Ketergantungan Hik-Connect (deep link berubah) | CCTV tidak terbuka | Fallback ke toko aplikasi + instruksi manual |

## 11. Status Pengerjaan (per 2026-12-12)

Strategi: **web lebih dulu** (D38); pekerjaan APK/Capacitor menyusul.

| Fase | Selesai | Belum |
|---|---|---|
| 0 Fondasi | T0.01–T0.15 | — |
| 1 Administrasi inti | T1.01–T1.38 (T1.31 menunggu langkah 👤 produksi, T1.32 menunggu pilot nyata) | — |
| 2 Keamanan | T2.01 (spike), T2.04–T2.16 versi web; T2.03 sisi web (registrasi push, service worker, `device_tokens`; mati otomatis tanpa `VITE_FIREBASE_*`) | **T2.02** Capacitor produksi; **T2.03** pengiriman FCM nyata (butuh proyek Firebase 👤); bagian native T2.09 (alarm layar penuh) dan T2.12 (scanner MLKit) |
| 3 Komunitas | T3.01–T3.10 | — |
| 4 Operasional & tata kelola | T4.01–T4.07, T4.10 (versi web; lihat catatan) | **T4.08** latihan runbook di staging 👤; **T4.09** audit manual NVDA/TalkBack (bagian otomatis selesai: `docs/a11y-audit.md`, 0 pelanggaran pada 68 rute); sisa T4.07: job purge audit 5 tahun (retensi foto absensi 6 bulan, PDF salinan data, dan batas 5 ekspor/jam sudah ada); T4.06 selesai (login perangkat baru dan ekspor massal sudah ada) |
| 5 Opsional | — | T5.01–T5.05 |
