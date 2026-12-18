# 06 — Alur Sistem & State Machine

> Diagram Mermaid (render di GitHub/VS Code). Nama RPC/fungsi merujuk ke `07-api-backend.md`.

## 1. Pendaftaran Warga & Verifikasi KK (F00/F01)

```mermaid
sequenceDiagram
  actor W as Calon kepala KK
  participant App
  participant EF as Edge Fn invite-redeem
  participant DB as Postgres
  actor RT as Ketua RT
  W->>App: Daftar (email, password, nama, setuju privasi)
  App->>DB: auth.signUp → trigger buat profiles
  W->>App: Konfirmasi email, login
  W->>App: Masukkan kode rumah (8 karakter)
  App->>EF: POST /invite-redeem {code}
  EF->>DB: cek rate limit (invite_attempts) → cari units.invite_code_hash
  alt kode salah
    EF-->>App: 400 invite.invalid_code (sisa percobaan)
  else kode benar
    EF->>DB: profiles.estate_id = unit.estate_id
    EF-->>App: {unit_label, has_active_household}
  end
  W->>App: Isi data KK + anggota (+NIK opsional)
  App->>DB: rpc submit_household(unit, occupancy, members[])
  DB->>DB: households(pending_verification) + residents + set_resident_identity
  DB-->>RT: notifikasi "KK baru menunggu verifikasi C-12"
  App->>W: Layar "Menunggu verifikasi"
  RT->>App: Buka /admin/warga/verifikasi
  alt setujui
    RT->>DB: rpc verify_household(id, 'approve')
    DB->>DB: status verified, bump claims_version pengguna
    DB-->>W: notifikasi "Data keluarga terverifikasi"
    W->>App: refreshSession → klaim roles+warga, occupied_unit_ids
  else tolak
    RT->>DB: rpc verify_household(id, 'reject', alasan)
    DB-->>W: notifikasi alasan → W bisa memperbaiki & kirim ulang
  end
```

**Undangan anggota:** kepala KK → `create_household_invite(resident_id)` → tautan `/undangan/{token}` dibagikan (WhatsApp) → anggota daftar/login → `accept_household_invite(token)` → `residents.user_id` terisi → anggota langsung aktif (tanpa verifikasi RT).

**Pendaftaran oleh pengurus (D63, T1.33):** jalur kedua menuju akun warga; jalur di atas tidak berubah.

```mermaid
sequenceDiagram
  actor P as Admin Sistem / Ketua RT (aal2)
  participant App
  participant EF as Edge Fn register-resident
  participant DB as Postgres
  actor W as Warga
  participant EA as Edge Fn resident-activate
  P->>App: /admin/warga/daftarkan (rumah, nama, email, HP, hunian)
  App->>EF: POST {unit_id, email, full_name, phone, occupancy}
  EF->>DB: prepare_resident_registration (peran fresh, RT, aal2, email belum ada) -> nonce
  EF->>DB: auth.admin.createUser(kata sandi acak dibuang, nonce di metadata)
  EF->>DB: finish_resident_registration -> KK verified (verify_household), token + hash
  EF-->>App: {token, expires_at}
  App->>P: dialog: tautan /aktivasi#t=token + tombol WhatsApp (wa.me)
  P-->>W: pesan WhatsApp berisi tautan
  W->>App: buka /aktivasi#t=token (fragment dihapus dari URL)
  App->>EA: POST {action:check, token}
  W->>App: kata sandi + persetujuan privasi
  App->>EA: POST {action:activate, token, password, consent_version}
  EA->>DB: consume_resident_activation(hash) (sekali pakai, 72 jam)
  EA->>EA: auth.admin.updateUserById(password)
  EA-->>App: {email} -> masuk otomatis
```

Tautan yang hilang atau kedaluwarsa dibuat ulang lewat `reissue_resident_activation` (daftar "Menunggu aktivasi"); tautan lama langsung hangus.

### State KK
```mermaid
stateDiagram-v2
  [*] --> pending_verification: submit_household
  pending_verification --> verified: verify(approve)
  pending_verification --> rejected: verify(reject)
  rejected --> pending_verification: resubmit
  verified --> moved_out: mark_household_moved_out
  moved_out --> [*]
```

## 2. Siklus Tagihan IPL & Pembayaran (F12/F02)

```mermaid
flowchart TD
  C[pg_cron 00:05 WIB pada tanggal terbit perumahan (bawaan tgl 1)<br/>generate_monthly_bills] --> B[bills status unpaid<br/>untuk setiap unit billable]
  B --> R1[Pengingat H-3, H0, tgl 20]
  B --> W{Warga bayar}
  W -->|Transfer| S[submit_payment<br/>bukti + pilih tagihan]
  S --> P[payments pending<br/>bills pending_verification]
  P --> V{Bendahara verifikasi}
  V -->|approve_payment| A[payments approved<br/>bills paid<br/>receipt terbit<br/>cash_transactions in<br/>kelebihan → unit_credits]
  V -->|reject_payment + alasan| X[payments rejected<br/>bills kembali unpaid]
  X --> W
  W -->|Tunai ke bendahara| T[record_cash_payment] --> A
  W -->|Saldo deposit cukup| D[apply_unit_credit otomatis saat generate] --> A
  W -->|Gateway Fase 5| G[create_gateway_invoice → webhook] --> A
  A --> N[notifikasi warga + kuitansi PDF]
```

### State Tagihan
```mermaid
stateDiagram-v2
  [*] --> unpaid
  unpaid --> pending_verification: submit_payment
  pending_verification --> paid: approve_payment
  pending_verification --> unpaid: reject_payment / cancel_payment
  unpaid --> unpaid: approve_payment atau record_cash_payment sebagian (Dicicil, paid_amount naik)
  unpaid --> paid: record_cash_payment / credit / gateway / cicilan terakhir
  unpaid --> waiver_pending: waive_bill (bendahara, alasan)
  waiver_pending --> waived: approve_waiver (ketua_rw)
  waiver_pending --> unpaid: reject_waiver (ketua_rw)
  unpaid --> cancelled: cancel_bill (bendahara, alasan)
  paid --> unpaid: void_receipt (bendahara + ketua_rw, alasan; paid_amount dikurangi)
  paid --> [*]
  waived --> [*]
  cancelled --> [*]
```

### State Pembayaran
```mermaid
stateDiagram-v2
  [*] --> pending: submit_payment
  pending --> approved: approve_payment
  pending --> rejected: reject_payment
  pending --> cancelled: cancel_payment (pengirim, sebelum diperiksa)
  approved --> [*]
```
Pembayaran tunai & gateway lahir langsung `approved`.

### Aturan alokasi `approve_payment`
1. Jika `p_allocations` null: alokasikan `amount` ke tagihan yang terhubung (dari `submit_payment`) urut `period` terlama.
2. Sisa > 0 → `unit_credits +sisa`.
3. Kurang → bendahara memberi `p_allocations` eksplisit `[{bill_id, amount?}]`; `amount` boleh lebih kecil dari sisa tagihan (D60): `paid_amount` naik, tagihan tetap `unpaid` (tampil "Dicicil") dan lunas saat `paid_amount = amount`. Alokasi tidak boleh melebihi sisa (`billing.amount_exceeds_remaining`). Tanpa `amount`, dipakai sisa penuh.
3a. Cicilan (D60): bila `installments_enabled`, warga memilih satu tagihan dan nominal; `submit_payment` menerima `p_allocations` dan `p_plan`. Satu cicilan menunggu verifikasi per tagihan. Kuitansi memuat tiap item dengan `paid_before`, `paid_after`, `remaining`, `installment_no`, dan `is_settled`.
4. Buat `receipts` (nomor dari `next_number('receipt:YYYY')`) dan transaksi kas sesuai aturan di bawah.

### Pencatatan kas (D32)
Prinsip: **saldo kas = uang yang benar-benar ada**, dan laporan per kategori tetap benar.

| Kejadian | Transaksi kas yang dibuat (kas tujuan pembayaran) |
|---|---|
| Pembayaran disetujui, tepat | satu transaksi `in` **per kategori** tagihan (`ipl`, `levy`, `asset_rental`) sebesar jumlah alokasinya |
| Kelebihan bayar / rupiah kode unik | tambahan `in` kategori `unit_deposit_in` sebesar kelebihan + baris `unit_credits` (+) |
| Saldo deposit dipakai untuk tagihan (cron/manual, `method='credit'`) | **reklasifikasi** pasangan di kas yang sama: `out unit_deposit_out` + `in ipl` (keduanya `is_reclassification = true`, net 0) + `unit_credits` (−) + kuitansi metode "Saldo deposit" |
| `void_receipt` | semua transaksi kas pembayaran itu di-void; `unit_credits` dari pembayaran itu dibalik |

Unique index `(payment_id, category_id, direction)` mencegah pencatatan ganda. Laporan arus kas menampilkan reklasifikasi terpisah (atau disembunyikan, dengan opsi "tampilkan reklasifikasi"); total IPL per bulan = Σ `in` kategori `ipl` termasuk reklasifikasi.

## 3. Tutup Buku Bulanan (F02)
```mermaid
sequenceDiagram
  actor B as Bendahara
  participant App
  participant DB
  B->>App: Laporan → "Tutup Buku November 2026"
  App->>DB: rpc preview_finance_period('2026-11-01')
  DB-->>App: ringkasan per kas (saldo awal, in, out, saldo akhir), transaksi pending
  alt ada transaksi pending_approval / pembayaran pending di bulan itu
    App-->>B: peringatan daftar yang harus diselesaikan
  end
  B->>App: Konfirmasi (aal2)
  App->>App: render PDF laporan (react-pdf)
  App->>DB: upload PDF ke documents (folder finance_reports)
  App->>DB: rpc close_finance_period(period, document_id)
  DB->>DB: finance_periods insert (summary snapshot)
  DB-->>App: ok → opsi buat pengumuman ringkasan
```

## 4. Panic Button (F07)

```mermaid
sequenceDiagram
  actor W as Warga C-12
  participant App
  participant DB
  participant EF as panic-dispatch
  participant FCM
  actor S as Security bertugas
  actor RT as Ketua RT
  actor N as Seluruh warga & pengurus
  W->>App: Tahan 3 dtk (atau ketuk + konfirmasi)
  App->>DB: rpc trigger_panic(lat?, lng?)
  DB->>DB: rate limit, panic_events(active, cancel_window_ends_at=now+10s)
  DB->>EF: pg_net POST {event_id, stage:'initial'}
  EF->>DB: resolve penerima initial (v_security_on_duty ∪ ketua_rt RT03; fallback semua security)
  EF->>DB: insert panic_recipients + notifications
  EF->>FCM: data message priority high (channel panic)
  FCM-->>S: Alarm layar penuh
  FCM-->>RT: Alarm
  App-->>W: "Sinyal terkirim" + pilih jenis (5 dtk)
  opt pilih jenis
    W->>DB: rpc set_panic_type
  end
  alt W batal ≤10 dtk
    W->>DB: rpc cancel_panic(null)
    DB->>EF: kirim "dibatalkan" ke penerima initial
  else tidak dibatalkan
    Note over DB: pg_cron panic_watchdog (tiap 5 dtk)
    DB->>EF: stage 'neighbors' (jika now ≥ cancel_window_ends_at & belum)
    EF->>FCM: ke semua warga terverifikasi + semua staf perumahan (kecuali pengirim)
    FCM-->>N: Alarm
  end
  opt Ketua RT / tetangga membantu
    RT->>DB: rpc join_panic_response(id) (log saja, tidak menghentikan eskalasi)
  end
  S->>DB: rpc acknowledge_panic(id) (hanya security/koordinator)
  DB-->>W: Realtime: "Pak Joko menuju lokasi"
  alt tidak ada ack dalam 60 dtk
    DB->>EF: stage 'escalation' (watchdog, idempoten via escalated_at)
    EF->>FCM: security/koordinator/ketua_rw/super_admin yang belum menerima (umumnya kosong sejak D44)
    App-->>W: tampilkan tombol Telepon Pos
  end
  S->>DB: rpc resolve_panic(id, 'resolved'|'false_alarm', catatan)
  DB-->>W: notifikasi selesai
```

### State Panic
```mermaid
stateDiagram-v2
  [*] --> active: trigger_panic
  active --> cancelled: cancel_panic (pengirim)
  active --> acknowledged: acknowledge_panic (security/koordinator)
  acknowledged --> resolved: resolve_panic
  acknowledged --> false_alarm: resolve_panic(false_alarm)
  active --> resolved: resolve_panic (koordinator/ketua_rw/super_admin, mis. tertangani lewat telepon)
  resolved --> [*]
  false_alarm --> [*]
  cancelled --> [*]
```

**Keandalan:**
- Watchdog pg_cron `panic_watchdog` setiap 5 detik memastikan tahap `neighbors` & `escalation` tetap terkirim walau pemanggilan awal Edge Function gagal; juga mengirim ulang tahap `initial` jika `panic_recipients` kosong 15 detik setelah trigger.
- Push dikirim ulang (maks 3×, jeda 20 s) ke penerima security yang belum `seen_at` selama status `active`.
- Notifikasi alarm yang belum terkirim dilewati (`skipped_stale`) bila darurat sudah dibatalkan/selesai atau umurnya > 10 menit, supaya antrean yang pulih tidak membunyikan HP untuk darurat yang sudah lewat; Vault kosong dicatat sebagai job `push_dispatch` gagal.
- Klien yang membuka aplikasi juga berlangganan Realtime `panic_events` (cadangan selain push).

## 5. Tamu dengan QR (F14)

```mermaid
sequenceDiagram
  actor H as Warga (tuan rumah)
  participant App
  participant DB
  actor G as Tamu
  participant EFp as visitor-pass-public
  actor S as Security
  H->>App: Tamu → Baru (nama, jenis, berlaku)
  App->>DB: rpc create_visitor_pass(...) → {pass_id, token}
  App->>H: Bagikan tautan https://domain/g/{token} (WhatsApp)
  G->>EFp: buka /g/{token}
  EFp->>DB: cari pass by sha256(token) (service role)
  EFp-->>G: halaman QR (nama tamu, Blok C, masa berlaku)
  G->>S: tunjukkan QR di gerbang
  S->>App: Scan QR (token dari URL)
  App->>DB: rpc preview_visitor_entry(token)
  alt valid
    DB-->>S: nama tamu, rumah C-12, tuan rumah, peringatan watchlist?
    S->>App: Izinkan Masuk
    App->>DB: rpc visitor_check_in(token)
    DB->>DB: validasi ulang, catat visitor_logs, perbarui status pass
    DB-->>H: notifikasi "Tamu Anda Budi sudah masuk"
  else kedaluwarsa/dibatalkan/terpakai
    DB-->>S: alasan → lanjut ke alur tamu tanpa QR
  end
  S->>App: Keluar (scan lagi / tombol)
  App->>DB: rpc visitor_check_out(log_id)
```

### Tamu tanpa QR
```mermaid
sequenceDiagram
  actor S as Security
  participant DB
  actor H as Tuan rumah
  S->>DB: rpc visitor_walk_in(unit, nama, jenis, keperluan, plat, foto?)
  DB->>DB: visitor_logs(awaiting_host, decision_deadline_at=now+180s)
  DB-->>H: push "Ada tamu: Andi (keperluan). Izinkan?" [Izinkan][Tolak]
  alt H menjawab
    H->>DB: rpc visitor_host_decide(log, approved|rejected)
    DB-->>S: Realtime: status checked_in / denied
  else lewat batas waktu
    DB-->>S: "Tuan rumah belum menjawab" → S memutuskan
    S->>DB: rpc visitor_security_decide(log, allow|deny, catatan)
  end
```
Kurir cepat: `visitor_courier(unit)` → langsung `checked_in`, notifikasi informatif ke tuan rumah.

## 6. Peminjaman Aset (F04)
```mermaid
stateDiagram-v2
  [*] --> requested: request_asset_loan (cek ketersediaan + lock)
  requested --> approved: decide(approve)
  requested --> rejected: decide(reject, alasan)
  requested --> cancelled: cancel (peminjam)
  approved --> cancelled: cancel (peminjam, sebelum mulai)
  approved --> borrowed: handover (kondisi, foto)
  borrowed --> returned: return (kondisi, foto)
  borrowed --> overdue: cron (now > end_at)
  overdue --> returned: return
  returned --> [*]
```
Aset `requires_approval=false` → `request_asset_loan` langsung `approved`. Biaya sewa > 0 → saat `approved` dibuat `bills(asset_rental)`.

## 7. Laporan Warga → Maintenance (F03/F15)
```mermaid
flowchart LR
  A[Warga kirim laporan] --> B[reports: new<br/>notif Ketua RT / koord security]
  B --> C{Pengurus}
  C -->|Tangani langsung| D[in_progress] --> E[resolved + catatan] --> F[Pelapor beri rating]
  C -->|Butuh perbaikan| G[convert_report_to_ticket] --> H[maintenance_tickets open]
  H --> I[scheduled → in_progress → done]
  I -->|biaya > 0| J[Catat pengeluaran kas, vendor] 
  I --> E
  C -->|Bukan masalah/duplikat| K[rejected + alasan]
```
Status laporan tertaut tiket: tiket `in_progress` → laporan `in_progress`; tiket `done` → laporan `resolved` (catatan penyelesaian disalin).

## 8. Voting & Musyawarah (F17)
```mermaid
sequenceDiagram
  actor P as Pengurus
  participant DB
  actor K as Kepala KK
  P->>DB: create poll (draft) + options
  P->>DB: rpc open_poll(id) (pada/ setelah opens_at; atau cron)
  DB->>DB: snapshot poll_eligible_units, eligible_unit_count, status open
  DB-->>K: notifikasi voting dibuka
  K->>DB: diskusi (poll_comments)
  K->>DB: rpc cast_vote(poll, options[]) [konfirmasi "tidak bisa diubah"]
  DB->>DB: poll_voters insert (PK cegah ganda) + private.ballot_buffer insert
  Note over DB: cron tiap 10 mnt: buffer → poll_ballots urutan acak
  Note over DB: cron open_close_polls: status closed saat closes_at
  DB-->>K: hasil (get_poll_results) + status kuorum
```

### State Voting
```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> open: open_poll
  open --> closed: closes_at (cron) / close_poll_early (alasan)
  draft --> cancelled
  open --> cancelled: cancel_poll (alasan; hasil tidak ditampilkan)
  closed --> [*]
```

## 9. Jadwal & Absensi Security (F09)
```mermaid
flowchart TD
  A[Koordinator susun jadwal bulanan<br/>grid tanggal × shift × pos] --> B[security_shifts scheduled]
  B --> C[Pengingat ke petugas H-1 & 1 jam sebelum]
  C --> D[Petugas: Mulai Jaga<br/>selfie + GPS, -15..+30 mnt]
  D --> E[on_duty; is_late jika >15 mnt]
  E --> F[Selesai Jaga → completed]
  B -->|tidak check-in s/d end_at| G[cron → absent<br/>notif koordinator]
  B --> H[Tukar shift: requester → target setuju → koordinator setuju]
```
`v_security_on_duty` dipakai untuk routing panic: shift `scheduled` atau `on_duty` yang rentang waktunya mencakup `now()` (tanpa menunggu check-in, agar alarm tetap sampai).

## 10. Pengumuman (F08)
```mermaid
flowchart LR
  A[Draft] -->|Terbitkan sekarang| C[published → notifikasi in-app ke audiens<br/>+ push otomatis sesuai preferensi penerima]
  A -->|Jadwalkan| B[scheduled] -->|cron tiap menit publish_due_announcements| C
  C -->|expires_at lewat / manual| D[archived]
```
Fan-out notifikasi: fungsi `private.fanout_announcement(id)` menyisipkan `notifications` untuk setiap pengguna dalam audiens (≤ 2.500 baris; satu insert-select). Push dikirim oleh `send-push` dalam batch 500 token per panggilan FCM.

## 11. Kegiatan & Rapat (F10/F20)
- Rapat: sekretaris membuat `events(kind=board_meeting)` + undangan (`event_attendees.invited=true`) → RSVP → H-1 & 1 jam pengingat (cron `event_reminders`) → notulen (`meeting_minutes`, `meeting_action_items`) → publikasi notulen → PDF ke Dokumen.
- Kegiatan berulang: `event_series` → cron harian `generate_series_events` membuat instance hingga `today + 90 hari` (idempoten via unique `(series_id, start_at)`). Mengubah seri: hanya memengaruhi instance masa depan yang belum punya RSVP; instance lama tetap.

## 12. Cron Job (ringkasan; detail `07-api-backend.md` §4)
| Job | Jadwal (WIB) | Fungsi |
|---|---|---|
| `generate_monthly_bills` | 00:05 pada tanggal terbit perumahan (bawaan tgl 1; D48) | tagihan IPL + pemakaian saldo deposit |
| `billing_reminders` | 08:00 harian | H-3, H0, tgl 20 tunggakan |
| `panic_watchdog` | tiap 5 detik | tahap tetangga, eskalasi, kirim ulang |
| `publish_due_announcements` | tiap menit | jadwal tayang & kedaluwarsa |
| `visitor_housekeeping` | tiap 5 menit | pass kedaluwarsa, tamu menunggu lewat batas |
| `asset_loans_overdue` | tiap 15 menit | tandai overdue + notifikasi |
| `security_absent_check` | tiap 15 menit | shift tanpa check-in → absent |
| `event_reminders` | tiap 15 menit | H-1 & 1 jam |
| `generate_series_events` | 02:00 harian | instance kegiatan berulang |
| `open_close_polls` | tiap menit | buka/tutup voting |
| `flush_ballot_buffer` | tiap 10 menit | pindahkan suara ke poll_ballots acak |
| `maintenance_schedule_tickets` | 03:00 harian | tiket perawatan rutin |
| `vendor_contract_reminders` | 08:00 harian | kontrak akan berakhir |
| `data_retention` | 03:30 tgl 1 | anonimisasi & hapus sesuai §22 skema |
| `cleanup_notifications` | 04:00 Minggu | hapus notifikasi > 6 bulan |
