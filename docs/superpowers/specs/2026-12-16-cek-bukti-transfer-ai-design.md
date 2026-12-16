# Cek Otomatis Bukti Transfer dengan AI (antrean) — Desain

Tanggal: 2026-12-16 · Status: menunggu persetujuan pengurus · Keputusan baru: D46

## 1. Maksud dan alasan

Bendahara kini membuka setiap bukti transfer satu per satu untuk memeriksa apakah itu benar bukti
transfer, tidak dimanipulasi, dan nominalnya sesuai. Pengurus sudah punya alur serupa di proyek lain
(n8n + WhatsApp, memakai `ai.sumopod.com`) dan ingin hal yang sama di SatuPagar.

Tujuan: AI memeriksa bukti **di belakang layar** (antrean, bukan saat warga menekan kirim) dan memberi
tanda pada antrean verifikasi Bendahara, sehingga yang jelas valid bisa disetujui cepat dan yang
meragukan langsung terlihat. Pengecekan manual oleh Bendahara tetap ada dan tetap yang menentukan.

## 2. Tujuan, bukan-tujuan, anti-tujuan

**Tujuan**
- Setiap pembayaran transfer baru masuk antrean pengecekan AI (bila fitur aktif untuk perumahan itu).
- Hasil AI tampil di antrean verifikasi sebagai lencana: **Valid (AI)**, **Perlu dicek** (disertai
  alasan), **Gagal dicek**, atau **Belum dicek**. Tersedia tombol "Cek ulang AI".
- Super Admin mengisi kunci API `ai.sumopod.com` dan menyalakan/mematikan fitur dari halaman pengaturan.
- Bila AI mati, kunci kosong, atau panggilan gagal, pembayaran tetap bisa dicek manual seperti sekarang.
- Bendahara dapat menyetujui sekaligus beberapa pembayaran bertanda Valid (AI).
- Fitur muncul sebagai sorotan di landing page dan dijelaskan di teks privasi.

**Bukan-tujuan**
- AI **tidak** menyetujui pembayaran, tidak menerbitkan kuitansi, tidak mengubah status tagihan.
  Alasan: AI hanya melihat gambar, bukan mutasi rekening; bukti palsu yang rapi bisa lolos.
- Menyetujui otomatis (bisa ditambah kemudian sebagai sakelar terpisah).
- Pengecekan ulang semua pembayaran lama saat fitur dinyalakan (tidak ada backfill; gunakan "Cek ulang AI").
- Membaca bukti PDF (hanya gambar JPEG/PNG/WebP; PDF ditandai "Tidak dicek AI", cek manual).
- Aturan nominal n8n (85rb, 110rb, dst.): milik proyek lain, tidak dibawa.

**Anti-tujuan:** pembayaran yang tertahan karena AI; kunci API bocor ke browser atau log; panggilan AI
memperlambat atau menggagalkan pengiriman bukti oleh warga; biaya AI tak terkendali; AI memutuskan uang.

## 3. Pendekatan yang dipertimbangkan

1. **Tabel antrean + pg_cron + Edge Function (dipilih).** Trigger memasukkan pekerjaan saat pembayaran
   dibuat; cron tiap menit memanggil Edge Function yang mengambil beberapa pekerjaan, memanggil AI, dan
   menulis hasil. Sama dengan pola pengiriman push yang sudah ada; bisa diuji pgTAP; coba-ulang dan
   pemulihan pekerjaan macet dikendalikan sendiri.
2. `pgmq` (ekstensi antrean Supabase). Ditolak: dependensi baru di luar `02` §3 dan lebih sulit diuji
   tanpa menambah kemampuan yang dibutuhkan.
3. Memanggil AI langsung saat warga mengirim bukti. Ditolak pengurus (berat, dan gagal-nya menghambat warga).
4. Memakai n8n. Ditolak: alur harus hidup di dalam aplikasi, per perumahan, tanpa layanan tambahan.

## 4. Model data (migration baru)

**`ai_check_settings`** (satu baris per perumahan): `estate_id` PK, `enabled boolean default false`,
`model text default 'gemini/gemini-3.1-flash-lite'`, `key_hint text` (4 karakter terakhir kunci),
`updated_at`, `updated_by`. **Kunci API tidak ada di tabel**: disimpan di Vault dengan nama
`sumopod_api_key:<estate_id>`. Hanya fungsi `security definer` yang membacanya, dan hanya `service_role`
yang boleh memanggil fungsi pembacanya.

**`payment_proof_checks`** (satu baris per pembayaran, unik pada `payment_id`): `id`, `estate_id`,
`payment_id`, `status` (`queued`, `running`, `valid`, `review`, `failed`, `skipped`), `attempts smallint`,
`next_attempt_at timestamptz`, `locked_at timestamptz`, `reason text`, `result jsonb` (hasil baca AI
yang sudah divalidasi: `is_bukti_transfer`, `is_manipulated`, `manipulation_reason`, `amount`, `from`, `to`,
`platform`, `transaction_date_ymd`, `transfer_note`), `model text`, `usage jsonb` (token), `checked_at`,
`created_at`. Tidak pernah di-DELETE (trigger `prevent_delete`). Tidak ada audit trigger pada tabel ini: barisnya memuat apa yang dibaca AI (nama, nomor rekening) dan setiap langkah antrean akan menyalinnya ke `audit_logs`; tabel itu sendiri adalah catatannya. Perubahan `ai_check_settings` tetap diaudit (hanya `key_hint`).

RLS (`05` §4): `payment_proof_checks` terbaca oleh peran keuangan (bendahara, ketua_rw, super_admin) di
perumahan itu; **warga tidak membaca tabel ini**. `ai_check_settings` terbaca super_admin. Semua tulis lewat fungsi.

## 5. Alur

1. **Masuk antrean.** Trigger `after insert on payments` (metode `transfer`, status `pending`, ada
   `proof_paths`) membuat baris `queued` bila `ai_check_settings.enabled` dan kunci terpasang. Bila tidak
   aktif, tidak ada baris (antrean menampilkan "Belum dicek"). Pengiriman bukti warga tidak tersentuh sama sekali.
2. **Dispatcher.** `pg_cron` tiap menit menjalankan `private.request_proof_check_dispatch()`: bila ada
   pekerjaan jatuh tempo, ia memanggil Edge Function `verify-payment-proofs` lewat `net.http_post` dengan
   `x-internal-secret` dari Vault (pola `request_push_dispatch`); Vault kosong dicatat di `job_runs`.
3. **Edge Function.** Mengklaim maksimal 5 pekerjaan (`for update skip locked`; pekerjaan `running` yang
   macet lebih dari 5 menit diambil ulang), untuk tiap pembayaran: ambil bukti pertama (gambar), buat URL
   bertanda tangan 10 menit dari bucket `payment-proofs`, panggil `POST https://ai.sumopod.com/v1/chat/completions`
   (non-streaming, `Authorization: Bearer <kunci>`, batas waktu 60 detik), parse JSON, hitung putusan, tulis hasil.
4. **Putusan (di kode, bukan oleh AI).** `valid` bila `is_bukti_transfer` dan bukan `is_manipulated` dan
   nominal terbaca = `payments.amount`. Selain itu `review` dengan alasan Bahasa Indonesia ("Nominal di bukti
   Rp X, diajukan Rp Y", "Bukan bukti transfer", alasan manipulasi dari AI). Penerima, tanggal, dan bank
   dicatat sebagai informasi; ketidakcocokan rekening tujuan hanya menjadi catatan, bukan penentu.
5. **Gagal dan ulang.** Galat jaringan, 5xx, 429, atau JSON tidak terbaca: percobaan naik, `next_attempt_at`
   = sekarang + 2^percobaan menit, maksimal 3 percobaan lalu `failed`. Kunci salah (401/403): `failed`
   tanpa ulang dan dicatat di `job_runs`. Bukti PDF: `skipped`. Batas harian 300 panggilan AI per perumahan
   (konstanta; setiap klaim dicatat di `private.proof_check_claims`, jadi coba ulang dan cek ulang ikut terhitung; lewat batas: `skipped`, alasan "Batas harian pengecekan AI tercapai").
6. **Cek ulang.** RPC `request_proof_recheck(payment_id)` (bendahara/super_admin, aal2) mengembalikan baris
   ke `queued` (percobaan 0), hanya untuk pembayaran masih `pending`.

Prompt memakai kerangka forensik n8n (deteksi bukti, tanda manipulasi, abaikan artefak kompresi),
dengan keluaran JSON ketat dan tanpa aturan nominal. Prompt **tidak** memuat nominal yang diklaim warga
maupun identitas apa pun (agar AI tidak terbawa), dan teks keluaran AI diperlakukan sebagai tidak tepercaya
(skema divalidasi, string dipotong, ditampilkan sebagai teks biasa).

## 6. RPC dan keamanan

| RPC | Siapa | Fungsi |
|---|---|---|
| `get_ai_check_settings()` | super_admin | `{enabled, model, key_hint, has_key}`; **tidak pernah** mengembalikan kunci |
| `set_ai_check_settings(p_enabled, p_model, p_api_key default null)` | super_admin, aal2 | menyimpan; `p_api_key` null = kunci tetap; kunci kosong string = hapus; kunci ditulis ke Vault |
| `request_proof_recheck(p_payment_id)` | bendahara/super_admin, aal2 | antre ulang |
| `claim_proof_checks(p_limit)` | hanya `service_role` | klaim pekerjaan + data pembayaran + kunci |
| `complete_proof_check(p_id, p_status, p_result, p_reason, p_usage)` | hanya `service_role` | tulis hasil, validasi nilai `status` |

Aturan: kunci API tidak pernah ke klien, log, atau `audit_logs` (kolom kunci tidak ada; audit mencatat
`key_hint` saja); Edge Function dijaga `x-internal-secret`; tautan bertanda tangan berumur 10 menit; fitur
mati bawaan dan hanya Super Admin yang menyalakannya; setiap perubahan pengaturan tercatat di audit.
Bukti transfer memuat nama dan nomor rekening yang dikirim ke pihak ketiga (ai.sumopod.com): teks privasi
diperbarui dan halaman pengaturan menampilkan pemberitahuan itu. `privacy_policy_version` **tidak** dinaikkan
(menaikkan memaksa semua pengguna menyetujui ulang; menunggu keputusan pengurus).

## 7. Antarmuka

- **Pengaturan → Pengecekan AI** (`/admin/pengaturan/ai`, Super Admin; entri `ADMIN_ACCESS` dan menu):
  sakelar aktif, kolom kunci API (sandi, tidak pernah diisi ulang dari server; tampil "Terpasang ••••ab12"),
  nama model, tombol Simpan, pemberitahuan privasi.
- **Antrean verifikasi** (`PaymentVerificationQueuePage`): lencana per pembayaran, penyaring status AI,
  panel alasan dan data terbaca, tombol "Cek ulang AI", dan "Setujui terpilih" untuk pembayaran bertanda
  Valid (AI) (menyetujui satu per satu lewat `approvePayment` yang ada; hasil berhasil/gagal dilaporkan).
  Persetujuan manual satu per satu tidak berubah.
- **Landing page**: satu kartu sorotan "Bukti transfer dicek AI" di `FeatureCards`/`content.ts`.

## 8. Pengujian

- pgTAP: trigger antrean (aktif/mati/tanpa kunci/PDF), `claim_proof_checks` tidak mengambil dua kali
  (skip locked) dan memulihkan pekerjaan macet, `complete_proof_check` menolak status tidak sah, RLS
  tiap tabel dan isolasi perumahan, kunci tidak terbaca peran mana pun selain `service_role`, RPC pengaturan
  (peran, aal2, kunci tak pernah dikembalikan), cek ulang hanya untuk `pending`.
- Unit (Vitest) untuk modul bersama Edge Function: penyusun prompt, pengurai JSON (dengan pagar kode
  markdown), penentu putusan, penjadwal coba-ulang, dengan `fetch` palsu.
- Vitest halaman: pengaturan, lencana/penyaring/setujui-terpilih di antrean, kartu landing.

## 9. Dokumen yang diperbarui

`README.md` (D46), `01-prd.md` (BR12.13), `04-database-schema.md`, `05-security.md` (§4 dan aliran data
ke pihak ketiga), `07-api-backend.md`, `CHANGELOG-DOCS.md`, teks privasi, dan runbook
`setup-lingkungan.md` (tidak ada rahasia global baru; kunci diisi per perumahan lewat aplikasi).

## 10. Keputusan saya sebagai perancang (mohon dikoreksi)

- AI hanya memberi lencana; Bendahara tetap menyetujui (pilihan 1).
- Nominal harus sama persis dengan yang diajukan warga; tanggal dan rekening tujuan hanya informasi.
- Hanya gambar yang dicek; PDF dilewati.
- Maksimal 3 percobaan, 5 pekerjaan per menit, 300 pengecekan per hari per perumahan.
- Tidak ada backfill saat fitur dinyalakan.
- Model bawaan `gemini/gemini-3.1-flash-lite` (dari alur n8n), dapat diganti Super Admin.
