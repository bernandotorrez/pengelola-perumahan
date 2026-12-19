# 07 — API & Backend (RPC, Edge Functions, Cron, Notifikasi)

## 1. Prinsip
- **Baca sederhana** → PostgREST langsung (`supabase.from('bills').select(...)`) dengan RLS.
- **Tulis yang menyentuh > 1 tabel, mengubah status, atau butuh validasi bisnis** → RPC Postgres (`supabase.rpc('approve_payment', {...})`).
- **Rahasia/pihak ketiga/akses publik tanpa login** → Edge Function.
- Semua RPC: `security definer`, `set search_path = ''`, cek `estate_id`, error berupa kode i18n (`RAISE EXCEPTION '<kode>' USING ERRCODE = 'P0001'`), `revoke execute from public, anon` lalu `grant to authenticated` (kecuali yang dinyatakan internal → hanya `service_role`).
- Parameter nominal bertipe `bigint`; tanggal periode `date` (tgl 1).
- **Idempotensi:** RPC yang dipanggil dari tombol yang bisa ditekan dua kali menerima `p_client_request_id uuid` opsional dan menyimpan hasil di `private.idempotency_keys (key, user_id, result jsonb, created_at)` selama 24 jam (wajib untuk `submit_payment`, `trigger_panic`, `cast_vote`, `create_visitor_pass`).

## 2. Katalog RPC

Kolom **Siapa** = pemeriksaan di dalam fungsi (*fresh* = cek tabel `user_roles`, bukan JWT). **aal2** = wajib MFA.

### 2.0 Struktur RT
| RPC | Parameter | Hasil | Siapa | Error utama |
|---|---|---|---|---|
| `update_rt` | `p_rt_id, p_name` | void | super_admin fresh, aal2 | `common.not_found`, `common.invalid_input`, `auth.mfa_required` |
| `set_rt_active` | `p_rt_id, p_active` | void | super_admin fresh, aal2; menonaktifkan ditolak bila RT masih punya KK yang belum pindah atau Ketua RT aktif | `rt.has_households`, `rt.has_head`, `common.not_found` |
| `move_block_to_rt` | `p_block_id, p_rt_id` | int jumlah rumah yang pindah | super_admin fresh, aal2; RT tujuan aktif, satu perumahan, berbeda dari RT sekarang | `common.not_found`, `rt.inactive`, `common.invalid_input` |

Nomor RT tidak dapat diubah (dipakai peran, kode undangan, dan label). `UPDATE` langsung pada `rts` hanya diizinkan untuk kolom `name`. Trigger menolak blok atau rumah baru di RT nonaktif (`rt.inactive`), termasuk lewat impor CSV. Aksi dicatat di `audit_logs` (`rpc:update_rt`, `rpc:set_rt_active`, `rpc:move_block_to_rt`). `move_block_to_rt` memindahkan blok, rumahnya, keluarga yang belum `moved_out`, dan wargamya; riwayat (tagihan, pembayaran, laporan, log) tetap di RT lama (D49). `UPDATE` langsung pada `blocks` hanya untuk kolom `name`, `map_image_path`, `sort_order`.

### 2.1 Onboarding & Warga
| RPC | Parameter | Hasil | Siapa | Error utama |
|---|---|---|---|---|
| `generate_unit_invite_code` | `p_unit_id` | `text` (kode polos, tampil sekali) | super_admin, ketua_rt (RT) fresh | `common.forbidden` |
| `submit_household` | `p_unit_id, p_occupancy, p_move_in_date, p_members jsonb[]` (nama, relationship, gender, birth_date, phone, residency_status, nik?) | `households.id` | pengguna dengan `profiles.estate_id` = unit.estate dan telah menukar kode unit ini (dicatat di `private.unit_claims`) | `household.already_pending`, `household.head_required`, `residents.nik_duplicate` |
| `prepare_resident_registration` | `p_unit_id, p_email, p_full_name, p_phone ('62…'), p_occupancy` | `uuid` nonce (10 menit) | super_admin fresh atau ketua_rt fresh RT rumah itu, aal2 | `common.forbidden`, `auth.mfa_required`, `common.not_found`, `resident.invalid_registration`, `resident.email_exists`, `resident.unit_has_household`, `resident.registration_pending` |
| `finish_resident_registration` | `p_nonce, p_user_id` | `jsonb {token, expires_at, user_id}` (token polos tampil sekali) | pemanggil yang sama dengan `prepare`; akun auth harus membawa nonce itu | `resident.registration_expired`, `common.forbidden`, `resident.unit_has_household` |
| `reissue_resident_activation` | `p_user_id` | `jsonb {token, expires_at}` | pendaftar berwenang atas RT rumah itu, aal2; hanya akun yang belum aktif | `common.forbidden`, `resident.already_active` |
| `list_pending_resident_activations` | — | daftar `{user_id, full_name, phone, unit_label, expires_at, expired}` tanpa token | super_admin atau ketua_rt (RT-nya), aal2 | `common.forbidden`, `auth.mfa_required` |
| `peek_resident_activation` / `consume_resident_activation` / `release_resident_activation` | `p_token_hash, p_ip` / `+ p_consent_version` / `p_token_hash` | `jsonb {status}` | **hanya `service_role`** (dipanggil `resident-activate`) | status `invalid`, `rate_limited` |

| `resubmit_household` | `p_household_id, p_members` | void | pengaju, status rejected | |
| `verify_household` | `p_household_id, p_decision ('approve'|'reject'), p_reason, p_replace_household_id?` | void | ketua_rt fresh (RT), aal2 | `household.not_pending` |
| `update_household` | `p_household_id, p_patch jsonb` (occupancy, move_in_date, voting_delegate_resident_id) | void | kepala KK; ketua_rt (RT) untuk occupancy/move_in_date. **Delegasi suara hanya oleh kepala KK** (akun sendiri) dari KK `verified`; delegasi harus anggota aktif ≥ 17 tahun (tanggal lahir wajib, zona Asia/Jakarta), bukan kepala KK | `household.delegate_not_adult`, `common.not_found`, `common.invalid_input` |
| `upsert_resident` | `p_household_id, p_resident jsonb` | `residents.id` | kepala KK; ketua_rt (RT) | `residents.head_change_requires_rt` |
| `deactivate_resident` | `p_resident_id, p_left_at, p_reason` | void | kepala KK; ketua_rt | |
| `mark_household_moved_out` | `p_household_id, p_move_out_date` | void | kepala KK; ketua_rt | |
| `set_resident_identity` | `p_resident_id, p_nik` | `text` masked | kepala KK (household sendiri); ketua_rt fresh (RT) | `identity.invalid_format`, `residents.nik_duplicate` |
| `set_household_kk_number` | `p_household_id, p_kk` | `text` masked | sama | |
| `reveal_resident_identity` | `p_resident_id, p_reason_code, p_reason_text` | `jsonb` (`{ok, value?, error?}`) | **ketua_rt fresh RT resident, aal2**, ≤ 30/jam | `identity.forbidden`, `identity.rate_limited`, `auth.mfa_required` |
| `reveal_household_kk_number` | `p_household_id, p_reason_code, p_reason_text` | `jsonb` (`{ok, value?, error?}`) | sama | |
| `create_household_invite` | `p_resident_id` | `text` token (sekali tampil) | kepala KK; resident usia ≥ 13 & belum punya akun | `invite.resident_has_account` |
| `accept_household_invite` | `p_token` | void | authenticated; token valid | `invite.expired`, `invite.used` |
| `get_population_stats` | `p_rt_id?, p_block_id?` | jsonb (total rumah per status hunian, KK, jiwa, hubungan, status tinggal, kelompok umur, gender, verifikasi) | BOARD (RT dibatasi rt_scopes); warga: tanpa parameter → hanya agregat perumahan | |
| `search_units` | `p_query text, p_limit int` | `{unit_id,label,rt_number,head_name}` | BOARD, security (head_name hanya nama depan + inisial untuk security) | |
| `grant_role` / `revoke_role` | `p_user_id, p_role, p_rt_id?` | void | super_admin fresh, aal2 | `roles.last_super_admin`, `roles.invalid_scope`, `rbac.managed_by_estate_role` (revoke pada baris yang dihasilkan peran kustom, §2.1b) |
| `update_estate_contact` | `p_name, p_address, p_city, p_security_post_phone` | void | super_admin fresh, aal2 | Menyimpan profil dan nomor pos perumahan dalam satu transaksi. |

### 2.1b Peran kustom & akses halaman per perumahan (D43)
Semua RPC di bawah `security definer`, memakai `private.lock_role_admin()`/`assert_role_admin()` (super_admin **fresh** + `aal2`, kunci baris `estates` agar perubahan peran berurutan; selain itu `common.forbidden`/42501) dan hanya bekerja pada perumahan pemanggil. Tiap perubahan menulis `audit_logs` (`rpc:<nama>`). Tabel `estate_roles`, `estate_role_assignments`, `estate_page_denies` hanya bisa dibaca langsung oleh super_admin perumahan itu (aal2); semua tulis lewat RPC.

| RPC | Parameter | Hasil | Error utama |
|---|---|---|---|
| `create_estate_role` | `p_name text, p_description text, p_base_roles app_role[]` | `uuid` (id peran) | `rbac.invalid_name` (2–60 karakter setelah trim), `rbac.invalid_description` (≤ 300), `rbac.invalid_base_roles` (kosong/null/elemen null), `rbac.super_admin_not_allowed`, `rbac.name_taken` (23505, tanpa membedakan huruf besar/kecil per perumahan), `rbac.too_many_roles` (maks. 30) |
| `update_estate_role` | `p_id, p_name, p_description, p_base_roles` | void; bila paket berubah, semua pemegang disinkronkan, klaim dinaikkan, mereka diberi notifikasi | di atas + `common.not_found`, `rbac.rt_required_for_holders` (menambah `ketua_rt` ke paket yang pemegangnya belum punya RT; tetapkan ulang dengan RT lebih dulu). Menghapus `ketua_rt` dari paket mengosongkan `rt_id` penetapan |
| `delete_estate_role` | `p_id` | void; mencabut baris bertag yang tidak dihasilkan peran kustom lain, menghapus penetapan lalu perannya | `common.not_found` |
| `assign_estate_role` | `p_user_id, p_estate_role_id, p_rt_id?` | void; idempoten (penetapan ulang dengan RT lain memindahkan RT baris `ketua_rt`) | `common.not_found` (peran bukan milik perumahan), `rbac.user_not_found` (akun bukan di perumahan ini / dianonimkan), `rbac.rt_required` (paket berisi `ketua_rt` tanpa RT), `rbac.invalid_rt`, `rbac.rt_not_allowed` (RT diberikan tetapi paket tanpa `ketua_rt`) |
| `revoke_estate_role` | `p_user_id, p_estate_role_id` | void; no-op bila tidak ditetapkan | `common.not_found` |
| `list_estate_roles` | — | `[{id, name, description, base_roles, holder_count, holders: [{user_id, full_name, rt_id, rt_number}], created_at, updated_at}]` urut nama; tanpa email/telepon | — |
| `set_page_access` | `p_role app_role, p_path text, p_allowed boolean` | void; `false` menyisipkan penolakan, `true` menghapusnya (tidak pernah menambah hak) | `rbac.protected_role` (`super_admin`), `rbac.invalid_path` (`^/admin(/[a-z0-9-]+)*$`, ≤ 120), `rbac.protected_path` (`/admin`, `/admin/pengaturan/peran`), `rbac.too_many_denies` (maks. 400), `common.invalid_input` |
| `reset_page_access` | `p_role app_role default null` | `integer` jumlah penolakan yang dihapus (semua, atau hanya satu peran) | — |
| `get_page_access_overrides` | — | `[{role, path}]` penolakan perumahan pemanggil (urut path, peran); `[]` bila bawaan | `common.forbidden` bila bukan peran pengurus (`private.is_board()`); tidak memerlukan aal2 |

Perubahan pada RPC lama (kontrak tetap): `grant_role` di atas baris yang dihasilkan peran kustom menjadikannya pemberian langsung (tag dilepas); `revoke_role` pada baris yang dikelola peran kustom ditolak `rbac.managed_by_estate_role` (cabut lewat `revoke_estate_role`/`update_estate_role`), dan setelah mencabut baris langsung, peran kustom yang masih menghasilkan peran yang sama menuliskannya kembali sebagai baris bertag.

### 2.2 Keuangan & E-IPL
| RPC | Parameter | Hasil | Siapa | Catatan |
|---|---|---|---|---|
| `upsert_billing_component` | `p_id uuid null, p_name (null pada update = nama tetap), p_is_active default true (null pada update = status tetap), p_sort_order null` | id | bendahara/super_admin fresh, aal2 | `p_id` null = buat; nama 2–60 karakter, unik per perumahan (tanpa membedakan huruf besar/kecil); maksimal 12 komponen; tidak ada hapus, hanya nonaktif |
| `set_billing_rates` | `p_effective_from, p_items jsonb [{component_id, amount}], p_note` | int jumlah baris | bendahara/super_admin fresh, aal2 | menggantikan `set_billing_rate`; atomik; `effective_from` tanggal 1 dan ≥ bulan berjalan; nominal bulat 1 – Rp1 triliun; komponen aktif milik perumahan, tanpa duplikat |
| `add_unit_component_exemption` | `p_unit_id, p_component_ids uuid[], p_valid_from, p_valid_until null, p_reason` | `uuid[]` | bendahara/super_admin fresh, aal2 | `valid_from` ≥ bulan berjalan; alasan ≥ 5 karakter; menolak rentang yang tumpang tindih dengan pengecualian aktif; satu baris per komponen, atomik |
| `revoke_unit_component_exemption` | `p_id` | void | bendahara/super_admin fresh, aal2 | mengisi `revoked_at`; tidak mengubah tagihan yang sudah terbit |
| `get_component_report` | `p_from, p_to` | `[{period, component_id, component_name, billed, paid, outstanding, waived}]` | bendahara, super_admin, ketua_rw fresh, aal2 | dari `bill_items` tagihan IPL bukan `cancelled`; tagihan lama tanpa item = baris `component_id` null; maksimal 24 bulan |
| `get_ai_check_settings` | — | `{enabled, model, key_hint, has_key}` | super_admin fresh | tidak pernah mengembalikan kunci (D46) |
| `set_ai_check_settings` | `p_enabled, p_model, p_api_key null` | void | super_admin fresh, aal2 | `p_api_key` null = kunci tetap, `''` = hapus (fitur otomatis mati), selain itu simpan ke Vault (8–300 karakter); mengaktifkan tanpa kunci → `common.invalid_input` |
| `request_proof_recheck` | `p_payment_id` | void | bendahara/super_admin fresh, aal2 | hanya pembayaran `pending`; fitur harus aktif; ditolak bila sudah `queued`/`running` |
| `claim_proof_checks` | `p_limit (maks 5)` | pekerjaan + kunci | **hanya `service_role`** (Edge Function) | klaim `for update skip locked`; melewati pembayaran tidak lagi pending, fitur mati, atau batas 300/hari |
| `complete_proof_check` | `p_id, p_status, p_result, p_reason, p_usage, p_retry_in_minutes` | void | **hanya `service_role`** | status `valid, review, failed, skipped, retry` |
| `generate_monthly_bills` | `p_estate_id, p_period` | int jumlah | **internal** (cron) + super_admin manual | idempoten; nominal = jumlah komponen yang berlaku pada `p_period` dikurangi pengecualian aktif, rincian di `bill_items`; rumah tanpa komponen tersisa dilewati; lalu `apply_unit_credits` |
| `create_advance_bills` | `p_unit_id, p_months int (1..12)` | `bills[]` | warga pemilik unit / bendahara | buat tagihan IPL bulan mendatang dengan tarif berlaku saat ini (tidak berubah jika tarif naik); pengecualian dievaluasi per periode; komponen yang belum punya tarif pada bulan berjalan memakai tarif yang berlaku pada periode tagihan; periode yang semua komponennya dikecualikan dilewati |
| `submit_payment` | `p_payment_id uuid` (dibuat klien **sebelum** unggah bukti; dipakai di path storage `{estate}/{unit}/{payment_id}/…` dan sekaligus kunci idempotensi), `p_unit_id, p_bill_ids uuid[], p_amount, p_transfer_date, p_sender_bank, p_proof_paths text[], p_cash_account_id, p_allocations jsonb?` (`[{bill_id, amount}]`, cicilan D60), `p_plan jsonb?` (`{mode, count?}`) | `payments.id` | penghuni (OCC) atau pemilik (OWN) unit | validasi: `p_payment_id` belum dipakai (jika sudah oleh pengguna yang sama → kembalikan hasil lama); semua bill milik unit & status `unpaid` (lock `for update`), file ada di storage path unit; set bills `pending_verification`; buat `payment_allocations` (amount = bill.amount, sementara); notifikasi bendahara; **D66:** `p_cash_account_id` harus rekening yang diterima semua tagihan terpilih (flag `for_ipl` / `for_levy`, atau rekening khusus iuran); kosong → rekening utama bersama yang cocok; tidak ada rekening bersama (mis. IPL dan iuran insidental tanpa rekening berflag keduanya) → `billing.destination_mismatch`. Pilihan tiap tagihan dibaca lewat `get_bill_destinations(p_unit_id)` → `(bill_id, cash_account_id, is_preferred)` |
| `cancel_payment` | `p_payment_id` | void | pengirim, status pending | bills kembali `unpaid` |
| `approve_payment` | `p_payment_id, p_allocations jsonb?` (`[{bill_id, amount?}]`) | `receipts` | bendahara fresh, aal2; **tidak boleh** `reviewed_by = submitted_by` | lihat `06` §2 aturan alokasi |
| `reject_payment` | `p_payment_id, p_reason_code, p_reason_text` | void | bendahara fresh, aal2 | |
| `record_cash_payment` | `p_unit_id, p_bill_ids, p_amount, p_cash_account_id, p_note, p_allocations jsonb?` | `receipts` | bendahara fresh, aal2 | langsung approved |
| `waive_bill` | `p_bill_id, p_reason` | void | bendahara fresh | `unpaid` → `waiver_pending` (tidak bisa dibayar/dipilih) |
| `approve_waiver` / `reject_waiver` | `p_bill_id, p_note` | void | ketua_rw fresh, aal2 | → `waived` / kembali `unpaid` |
| `apply_unit_credits` (internal + bendahara) | `p_unit_id?` | int | cron setelah generate tagihan | pakai saldo deposit untuk tagihan terlama yang `unpaid`; buat payment `method='credit'` approved + kuitansi + reklasifikasi kas (`06` §2 *Pencatatan kas*) |
| `cancel_bill` | `p_bill_id, p_reason` | void | bendahara fresh | hanya `unpaid` |
| `get_approval_matrix` | — | jsonb per proses `{is_default, ranges[]}` | board | aturan yang berlaku (tersimpan atau bawaan) |
| `get_role_labels` / `set_role_labels` | — / `{role: nama}` | jsonb / void | semua pengguna perumahan / super_admin fresh, aal2 | nama tampilan peran sistem per perumahan (D53); nilai kosong menghapus penggantian; `approval.label_taken` bila bentrok |
| `set_approval_rules` / `reset_approval_rules` | proses, rentang `[{amount_from, amount_to, levels[]}]` (sampai 8 tingkat); tiap tingkat = satu penyetuju atau larik penyetuju (`ketua_rw`, `custom:<id peran kustom>`) | void | super_admin fresh, aal2 | rentang bersambung dari 0, terakhir terbuka, maks. 2 tingkat berperan beda, peran harus dipegang seseorang; audit + notifikasi Ketua RW; galat `approval.invalid_ranges`, `approval.invalid_role`, `approval.role_unfilled` |
| `get_asset_loan_approvals` | `p_loan_ids uuid[]` | jsonb `[{loan_id, level_done, next_approvers[{ref,name}], can_decide, approved_by_me}]` | dewan pengurus atau peminjam sendiri | Hanya untuk pinjaman berstatus `requested` dan hanya bila ada aturan matriks `asset_loan`; kosong bila tidak. `can_decide` = pemegang tingkat berikutnya (atau Admin Sistem) yang bukan peminjam dan belum menyetujui |
| `decide_approval_request` / `cancel_approval_request` / `list_pending_approvals` | id, `approve`/`reject`, alasan | void / jsonb | penyetuju tingkat berikutnya (peran atau super_admin, bukan pemohon, bukan penyetuju tingkat sebelumnya) | untuk pembatalan kuitansi dan penerbitan iuran; `void_receipt` mengembalikan `voided` atau `pending_approval`, `publish_levy` mengembalikan -1 bila menunggu persetujuan |
| `cancel_advance_bill` | `p_bill_id` | void | penghuni/pemilik rumah | hanya tagihan `is_advance` berstatus `unpaid`; dibatalkan dengan alasan "Dibatalkan oleh warga" (`billing.bill_not_payable` bila sedang diverifikasi, `common.invalid_input` bila bukan tagihan di muka) |
| `list_admin_levies` | — | daftar iuran aktif dan draf | pengurus perumahan | Kartu menampilkan `approval_level` (0 bila tidak menunggu) dan `approvers` (nama dan jabatan penyetuju tingkat aktif). Pemohon dan penyetuju tingkat sebelumnya dikecualikan. |
| `create_levy` | nama, keterangan, nominal, jatuh tempo, RT sasaran (kosong = semua), rekening | id | bendahara/super_admin fresh, aal2 | membuat **draf**; tidak ada tagihan |
| `update_levy` | `p_levy_id` + data yang sama | void | idem | hanya draf; `common.invalid_input` bila sudah terbit/dibuang |
| `archive_levy` | `p_levy_id` | void | idem | membuang draf (status `archived`, tidak dihapus) |
| `publish_levy` | `p_levy_id` | int jumlah rumah | idem | draf → `published`; bills `levy` untuk rumah `is_billable` di RT sasaran; notifikasi "Iuran {nama} sudah dibuka" (aplikasi + push). `UPDATE` langsung tabel `levies` dicabut |
| `void_receipt` | `p_receipt_id, p_reason` | void | bendahara + ketua_rw fresh | membatalkan payment → bills `unpaid`, cash tx void |
| `record_cash_transaction` | `p_cash_account_id, p_category_id, p_direction, p_amount, p_trx_date, p_description, p_attachment_paths, p_vendor_id?, p_ticket_id?` | id | bendahara fresh, aal2 | out ≥ threshold → `pending_approval` + notif ketua_rw |
| `approve_cash_transaction` / `reject_cash_transaction` | `p_id, p_note` | void | ketua_rw fresh, aal2 | |
| `void_cash_transaction` | `p_id, p_reason` | void | bendahara fresh, aal2 | tidak untuk tx dari payment (pakai void_receipt); periode tertutup ditolak |
| `transfer_between_cash_accounts` | `p_from, p_to, p_amount, p_date, p_note` | void | bendahara fresh, aal2 | dua transaksi: `out` kategori `transfer_out` di kas asal, `in` kategori `transfer_in` di kas tujuan |
| `update_finance_settings` | `p_patch jsonb` (ipl_due_day, ipl_issue_day, ipl_auto_issue, unique_code_enabled, late_fee_*, expense_approval_threshold, default_payment_cash_account_id) | void | bendahara fresh, aal2 | kolom lain `estate_settings` hanya super_admin; `ipl_issue_day` 1–28; tanggal terbit boleh melewati `ipl_due_day` (cron lalu menerbitkan bulan berikutnya, D48) |
| `delete_cash_account` | `p_account_id` | void | bendahara atau super_admin fresh, aal2 | D68: hanya akun kosong dan belum dipakai; galat `finance.account_has_balance`, `finance.account_has_transactions`, `finance.account_in_use`; tercatat di `audit_logs` |
| `preview_finance_period` / `close_finance_period` | `p_period[, p_document_id]` | jsonb / void | bendahara fresh, aal2 | |
| `get_cash_summary` | `p_from, p_to, p_cash_account_id?` | jsonb (saldo, in/out per kategori per bulan) | semua warga estate (agregat) | |
| `get_compliance_dashboard` | `p_period, p_rt_id?, p_block_id?` | jsonb: kpi, trend 12 bln, heatmap block×month, per_rt, per_block | bendahara, ketua_rw, super_admin; ketua_rt (RT) | baca `v_unit_ipl_status` |
| `get_admin_dashboard_summary` | — | jsonb `{reports, tickets, panic, visitors, guards}`: hanya hitungan per status, tanpa nama atau teks bebas; bagian yang tidak boleh dibaca peran pemanggil bernilai `null` | semua peran pengurus; per bagian: `reports` (aal2; `can_review_report` per baris, ketua_rt hanya RT-nya, koordinator_security hanya kategori keamanan), `tickets` (super_admin, ketua_rw, ketua_rt, bendahara, sekretaris), `panic` (empat peran panic, aal2), `visitors` dan `guards` (super_admin, ketua_rw, koordinator_security) | Untuk dasbor `/admin`. Selalu terbatas pada `private.estate_id()`. Aturan tiap bagian meniru kebijakan RLS tabel sumbernya; pgTAP 091. |
| `get_arrears` | `p_min_months int, p_rt_id?, p_limit?, p_cursor?, p_block_id?, p_status?, p_period?` | rows (unit, penanggung, months, total, last_paid) | sama | Cursor adalah label rumah terakhir. Urutan: total tunggakan menurun, lalu label rumah. `p_period` membatasi tagihan sampai bulan yang dipilih. |
| `send_payment_reminders` | `p_unit_ids uuid[]` | int | bendahara, ketua_rt (RT) | maks 1×/unit/3 hari |
| `get_unit_balance` | `p_unit_id` | jsonb (tunggakan = Σ sisa, deposit, `remaining_total`, `installment_bill_count`, `paid_in_installments_total`) | anggota unit, bendahara | |
| `cancel_installment_plan` | `p_bill_id, p_reason` | void | bendahara fresh, aal2 | menutup rencana aktif; `paid_amount` tidak berubah |
| `list_installment_overview` | `p_period?, p_rt_id?, p_limit, p_cursor?` | `{rows, total_remaining, total_bills}` | pengurus keuangan, ketua_rw, ketua_rt (RT-nya) | tagihan IPL `unpaid` dengan `paid_amount > 0`; `parts_left` untuk mode fixed |
| `next_number` (private) | `p_estate_id, p_scope` | bigint | internal | `insert … on conflict do update set last_value = last_value + 1 returning` |

### 2.3 Laporan, Aset, UMKM, CCTV
| RPC | Parameter | Siapa |
|---|---|---|
| `create_report` | `p_id, p_unit_id, p_category, p_title, p_description, p_location, p_visibility, p_photo_paths` → ID | Warga terverifikasi di unit tersebut. Unggah foto ke path `{estate_id}/{p_id}/{uuid}.jpg` sebelum kirim. |
| `list_reports` | `p_scope` (`mine`, `nearby`, `detail`, `staff`), ID laporan, kursor dan filter opsional | Akun di estate yang sama. Untuk laporan sekitar, identitas pelapor dan alamat rumah dibatasi pada pelapor dan petugas yang berwenang. |
| `add_report_comment` | `p_report_id, p_body, p_internal` → ID | Pelapor dan pengurus dalam cakupan laporan. Komentar internal memerlukan peran pengurus dan MFA. |
| `update_report_status` | `p_report_id, p_status, p_note` | pengurus yang berhak atas laporan |
| `assign_report` | `p_report_id, p_user_id` | sama |
| `list_report_assignees` | `p_report_id` → daftar pengurus dalam cakupan laporan | sama |
| `convert_report_to_ticket` | `p_report_id, p_priority, p_facility_id?` → ticket id | sekretaris, ketua_rw, super_admin, ketua_rt (RT); koordinator_security untuk kategori `security` (aturan `can_manage_report`, MFA). Laporan harus `new`/`in_progress` dan belum punya tiket |
| `rate_report` | `p_report_id, p_rating, p_comment` | pelapor, status resolved |
| `request_asset_loan` | `p_asset_id, p_quantity, p_start_at, p_end_at, p_purpose, p_event_id?` → loan id | warga terverifikasi; lock `assets` row `for update`; hitung `sum(quantity)` overlap status approved/borrowed/overdue; durasi ≤ `max_days` |
| `get_asset_availability` | `p_asset_id, p_from, p_to` → `[{start_at,end_at,quantity_used}]` | semua warga dan staf dalam perumahan, tanpa identitas peminjam |
| `list_assigned_asset_loans` | → pinjaman untuk aset yang ditangani pengguna | PIC aset, sesi MFA |
| `decide_asset_loan` | `p_loan_id, p_decision, p_reason` | sekretaris, ketua_rw, super_admin, PIC aset, sesi MFA |
| `handover_asset` / `return_asset` | `p_loan_id, p_condition, p_photo_paths, p_note` | peran yang sama dengan persetujuan, sesi MFA. Minimal satu foto dari folder privat pinjaman |
| `cancel_asset_loan` | `p_loan_id` | peminjam. Tagihan sewa yang belum dibayar dibatalkan dengan alasan. Tagihan dengan pembayaran dalam verifikasi atau yang sudah lunas tetap tercatat untuk penanganan bendahara |
| `submit_business_for_review` | `p_business_id` | pemilik, dari draft/rejected/inactive |
| `moderate_business` | `p_business_id, p_decision (active/rejected), p_reason?` | sekretaris, ketua_rw, super_admin dengan MFA. Alasan wajib untuk penolakan |
| `set_business_owner_status` | `p_business_id, p_status (draft/inactive)` | pemilik, untuk menarik pengajuan, membuka usaha aktif sebagai draf, atau menonaktifkannya |

Jika stok kurang, `asset.unavailable` membawa jumlah yang masih tersedia pada `details`.

### 2.4 Panic
| RPC | Parameter | Hasil | Siapa | Catatan |
|---|---|---|---|---|
| `trigger_panic` | `p_unit_id uuid default null, p_lat?, p_lng?, p_accuracy?, p_client_request_id` | `{id, cancel_window_ends_at, security_phone}` | warga: `p_unit_id` null → unit dari `occupied_unit_ids`; staf/pengurus tanpa rumah: `p_unit_id` wajib (pilih rumah lokasi kejadian) | rate limit `panic_max_per_hour`; trigger `enqueue_panic_dispatch` |
| `set_panic_type` | `p_id, p_type` | void | pengirim | |
| `cancel_panic` | `p_id, p_reason?` | void | pengirim; setelah jendela batal → `p_reason` wajib | kirim notifikasi pembatalan ke `panic_recipients` |
| `acknowledge_panic` | `p_id` | `{acknowledged_by_name}` | **security, koordinator_security** saja (fresh) | hanya dari `active`; ack pertama menang (`update … where status='active'`); menghentikan eskalasi |
| `join_panic_response` | `p_id` | void | penerima mana pun (ketua_rt, tetangga, pengurus) | hanya mencatat `panic_event_logs(action='helping')` + Realtime; **tidak** mengubah status/eskalasi |
| `resolve_panic` | `p_id, p_outcome ('resolved'|'false_alarm'), p_note` | void | security (yang acknowledge), koordinator, ketua_rw, super_admin | `false_alarm` ≥2/30 hari → notif ketua_rt |
| `mark_panic_seen` | `p_id` | void | penerima | isi `panic_recipients.seen_at` |
| `get_panic_event` | `p_id` | detail dan aksi yang diizinkan | pengirim, penerima, pengurus, petugas | Memakai cakupan estate dan akses kejadian. |
| `list_panic_events` | `p_before?, p_limit?, p_open_only?, p_before_id?` | ringkasan kejadian | sesuai akses RLS | Urut terbaru. Sertakan waktu dan ID baris terakhir untuk halaman berikutnya. |
| `get_panic_dispatch_targets` (private) | `p_event_id, p_stage` | `user_id[]` | internal | initial: on-duty security ∪ ketua_rt(rt) — jika kosong: semua security + koordinator; neighbors: residents aktif dgn user_id di block (verified) − pengirim − sudah menerima; escalation: semua security, koordinator, ketua_rw, super_admin − sudah menerima |

### 2.5 Pengumuman, Kegiatan, Rapat
| RPC | Parameter | Siapa |
|---|---|---|
| `publish_announcement` | `p_id, p_publish_at?` | penulis berhak (validasi audiens untuk ketua_rt) |
| `get_announcement_read_stats` | `p_id` → `{read_users, read_units, audience_units}` | penulis, sekretaris, ketua_rw, super_admin |
| `mark_announcement_read` | `p_id` | semua (upsert) |
| `rsvp_event` | `p_event_id, p_status` | audiens; kapasitas dicek; kegiatan klub hanya untuk anggota dan pengurus klub (D67) |
| `list_clubs` | — → `{id, name, sport, description, is_active, member_count, is_member, next_event_at}` | semua peran di perumahan; klub nonaktif hanya untuk BOARD (D67) |
| `join_club` / `leave_club` | `p_club_id` | `join_club` hanya penghuni rumah dengan KK `verified`; idempoten (D67) |
| `list_club_members` | `p_club_id` → `{user_id, full_name, joined_at}` | sekretaris, ketua_rw, super_admin (AAL2) (D67) |
| `remove_club_member` | `p_club_id, p_user_id` | sekretaris, ketua_rw, super_admin (AAL2) (D67) |
| `list_meeting_invitees` | — | sekretaris, ketua_rw, super_admin (AAL2). Pengguna ber-peran di perumahan yang sama |
| `invite_to_meeting` | `p_event_id, p_user_ids` | sekretaris, ketua_rw, super_admin. Hanya rapat `scheduled` yang belum mulai. Idempoten; mengembalikan jumlah undangan baru dan mengirim notifikasi |
| `list_meeting_attendees` | `p_event_id` → `{user_id, full_name, rsvp, attended}` | BOARD (AAL2) |
| `save_meeting_minutes` | `p_event_id, p_summary, p_decisions jsonb [{text}], p_present_user_ids` | sekretaris (AAL2). Hanya setelah rapat mulai dan sebelum diterbitkan. Mengisi daftar hadir |
| `add_meeting_action_item` | `p_event_id, p_title, p_assignee, p_due_date` | sekretaris (AAL2). Notulen draf harus ada; penanggung jawab dari `list_meeting_invitees`; tenggat wajib |
| `publish_minutes` | `p_event_id, p_document_id, p_minutes_updated_at, p_event_updated_at` | sekretaris. Rapat sudah berakhir; PDF diunggah klien ke `documents/{estate}/{document_id}/{event_id}.pdf`. Versi dari data yang menjadi sumber PDF harus sama dengan versi terkini (`meeting_minutes_changed`). Menyimpan dokumen di folder Notulen Rapat (akses `board`) |
| `list_my_meeting_actions` | — | penanggung jawab. Hanya tindak lanjut belum selesai milik pemanggil |
| `complete_action_item` | `p_id` | penanggung jawab, sekretaris |
| `generate_series_events` | `p_series_id?` | internal + pembuat seri |
| `download_event_ics` | (klien membuat .ics sendiri dari data event — tanpa RPC) | |

### 2.6 Security & Tamu
| RPC | Parameter | Siapa | Catatan |
|---|---|---|---|
| `security_check_in` / `security_check_out` | `p_shift_id, p_photo_path, p_lat, p_lng` | petugas shift | jendela -15..+30 mnt; set `is_late` |
| `get_security_roster` | `p_from, p_to` | security, koordinator, pengurus | nama + shift + pos |
| `copy_security_schedule` | `p_from_start, p_from_end, p_to_start` | koordinator | lewati tumpang tindih, laporkan konflik |
| `request_shift_swap` | `p_shift_id, p_target_user_id, p_target_shift_id?, p_reason?` → ID permintaan | petugas pemilik shift | Target shift kosong berarti alih tugas. |
| `respond_shift_swap` / `decide_shift_swap` | `p_request_id, p_approve` | petugas tujuan / koordinator dengan MFA | Perubahan penugasan berlaku setelah keputusan koordinator. |
| `list_shift_swap_requests` | — | pihak terkait, koordinator dengan MFA | Nama, jadwal, alasan, dan status dalam estate. |
| `get_security_attendance_summary` | `p_month` | petugas sendiri, koordinator, Ketua RW, super_admin | Jumlah shift, selesai, absen, dan terlambat per petugas. |
| `create_visitor_pass` | `p_unit_id, p_visitor_name, p_type, p_phone?, p_plate?, p_purpose?, p_valid_from, p_valid_until, p_multi_entry, p_client_request_id` → `{pass_id, token, url}` | anggota unit | token = 16 byte pertama HMAC-SHA256 atas perumahan, pembuat, dan UUID acak kartu dengan kunci Vault `visitor_card_key_v1`, dikodekan base64url. Simpan SHA-256 token. `url` berisi jalur `/g/{token}` pada origin web |
| `get_my_visitor_code` | `p_pass_id, p_replace_legacy=false` → token atau null | Hanya pembuat yang masih menghuni unit terverifikasi, kartu aktif dan belum kedaluwarsa. Kartu lama mengembalikan null sampai pembuat mengonfirmasi penggantian kode. |
| `cancel_visitor_pass` | `p_pass_id` | host / anggota unit | |
| `get_my_visitor_manual_code` | `p_pass_id` → teks 6 angka | Pembuat terverifikasi, kartu aktif. Alokasi saat pertama dibuka. |
| `visitor_manual_entry` | `p_code, p_confirm_pass_id?` → pratinjau atau hasil masuk | Security perumahan. Konfirmasi memakai ID kartu dari pratinjau. Maksimal 20 permintaan per menit per petugas, termasuk konfirmasi. |
| `preview_visitor_entry` | `p_token` → `{action, log_id, visitor_name, unit_label, host_name, purpose, watchlist_warning}` | security | Periksa kartu dan tawarkan masuk atau keluar. Pratinjau tidak menulis log. |
| `visitor_check_in` | `p_token` → `{log_id, visitor_name, unit_label, host_name, purpose, watchlist_warning?}` | security | validasi waktu & status; multi-entry: tidak berubah `used` sampai kedaluwarsa |
| `visitor_walk_in` | `p_unit_id, p_name, p_type, p_purpose, p_plate?, p_photo_path?` → log id | security | Notifikasi di aplikasi untuk penghuni aktif. Tautan membuka `/tamu?permintaan=<log_id>`. |
| `visitor_courier` | `p_unit_id, p_type ('courier'|'ride_hailing'), p_note?` | security | langsung checked_in |
| `visitor_host_decide` | `p_log_id, p_decision` | anggota unit tujuan | hanya saat `awaiting_host` |
| `visitor_security_decide` | `p_log_id, p_allow boolean, p_note` | security | setelah `decision_deadline_at` |
| `visitor_check_out` | `p_log_id` | security | |
| `list_inside_visitors` | — | security, koordinator | Tamu yang belum keluar dalam estate, dengan tanda lewat 24 jam. |

Untuk `create_visitor_pass`, klien memakai UUID acak yang sama saat mengulang permintaan. Cache idempotensi menyimpan respons terenkripsi selama jendela ulang 24 jam. UUID permintaan asli diperlukan untuk membuka hasil dan tidak disimpan di database.

### 2.7 Maintenance, Vendor, Dokumen
| RPC | Parameter | Siapa |
|---|---|---|
| `create_maintenance_ticket` | `p_id, p_title, p_description, p_facility_id, p_priority, p_assignee_id?, p_vendor_id?, p_cost_estimate?, p_before_photo_paths?` → id | pengurus (aal2) atau `security`. Security tidak boleh mengisi penanggung jawab, vendor, atau estimasi. Idempoten per `p_id`; foto diunggah dulu ke `media/{estate}/tickets/{p_id}/` (bukan `report-photos`, karena kebijakan bucket itu terikat ke tabel `reports`) |
| `update_maintenance_ticket` | `p_ticket_id, p_title, p_description, p_priority, p_facility_id, p_assignee_id, p_vendor_id, p_cost_estimate, p_scheduled_at, p_before_photo_paths` | assignee, sekretaris, ketua_rw, super_admin (aal2); hanya tiket terbuka/dijadwalkan/dikerjakan. Vendor harus `active`, penanggung jawab harus berperan pengurus di perumahan yang sama |
| `update_ticket_status` | `p_ticket_id, p_status, p_note, p_actual_cost?, p_after_photo_paths?, p_scheduled_at?` | assignee, sekretaris, ketua_rw, super_admin (aal2). Transisi: open→scheduled/in_progress/cancelled, scheduled→in_progress/cancelled, in_progress→done/cancelled. `done` dan `cancelled` wajib catatan; `scheduled` wajib jadwal. Efek samping: laporan tertaut ikut berubah (in_progress/resolved dengan catatan disalin; saat tiket dibatalkan laporan dilepas dari tiket dan alasan disimpan sebagai komentar internal), jadwal rutin dimajukan saat done/cancelled, pelapor diberi notifikasi |
| `record_ticket_expense` | `p_ticket_id, p_cash_account_id, p_category_id` → cash tx id | bendahara/super_admin (aal2). Hanya tiket `done` dengan biaya aktual > 0 dan belum punya pengeluaran aktif; memanggil `record_cash_transaction`, sehingga ambang persetujuan (`pending_approval`) tetap berlaku |
| `list_maintenance_assignees` | — | pengurus; daftar calon penanggung jawab |
| `get_report_ticket` / `get_ticket_report` | `p_report_id` / `p_ticket_id` | pengurus yang berhak atas laporan; kolom `reports.maintenance_ticket_id` tidak dibuka ke klien |
| `set_vendor_bank_account` | `p_vendor_id, p_bank_name, p_account_number, p_account_holder` (tiga teks null = hapus) | sekretaris, super_admin, bendahara (aal2). Hanya menulis; mengisi `vendors.bank_account_masked`. Pembacaan penuh lewat SELECT `vendor_bank_accounts` untuk bendahara, ketua_rw, super_admin (aal2, peran segar) |
| `rate_vendor` | `p_vendor_id, p_ticket_id, p_rating, p_comment` | pengurus (aal2). Tiket harus `done` dan milik vendor itu; menilai ulang menggantikan penilaian sebelumnya |
| `get_vendor_overview` | `p_vendor_id` | pengurus; jumlah tiket, rata-rata penilaian, total dibayar dan menunggu persetujuan (dari transaksi kas tertaut `vendor_id`) |
| `create_document` | `p_document_id, p_folder_id, p_title, p_description, p_tags, p_access_level, p_access_roles, p_doc_date, p_file_path, p_file_name, p_mime, p_size` → uuid | sekretaris, super_admin, bendahara (folder finance), aal2 + peran fresh. Berkas diunggah klien lebih dulu ke `documents/{estate}/{document_id}/{uuid}.{ext}` oleh pemanggil; RPC memeriksa path, objek storage (pemilik = pemanggil), MIME (PDF/DOCX/XLSX/JPG/PNG) dan ukuran ≤ 20 MB dari metadata storage, menormalkan tag (huruf kecil, unik, maks 10 × 30 karakter), mewajibkan daftar peran untuk `restricted`, membuat versi 1 dan mencatat `audit_logs` |
| `update_document` | `p_document_id, p_folder_id, p_title, p_description, p_tags, p_access_level, p_access_roles, p_doc_date` | peran penulis seperti di atas, **dan** dokumen harus terlihat oleh pemanggil (dokumen `restricted` yang tidak memuat peran pemanggil dijawab `documents.errors.not_found`). Perubahan akses dicatat di `audit_logs` (data lama/baru) |
| `add_document_version` | `p_document_id, p_file_path, p_mime, p_size, p_file_name?, p_note?` → nomor versi | sama seperti `update_document`. Versi lama tetap di `document_versions` (versi 1 dibuat otomatis bila dokumen lama belum punya baris versi) dan bisa diunduh |
| `archive_document` | `p_document_id` | sama; mengisi `archived_at` (dokumen dan berkas tidak dihapus) |
| `restore_document` | `p_document_id` | sama seperti `archive_document` (aal2, terlihat oleh pemanggil, `can_write_document` pada foldernya); mengosongkan `archived_at`; audit `rpc:restore_document`. Security definer karena `documents_select` menyembunyikan baris terarsip |
| `list_archived_documents` | `p_folder_id?`, `p_limit?` | aal2; hanya dokumen terarsip yang boleh dibaca **dan** ditulis pemanggil (sekretaris/super_admin; bendahara di folder keuangan); tanpa unduh/pratinjau karena RLS storage mengikuti `documents_select` |
| `search_documents` | `p_query?, p_folder_id?, p_year?, p_limit?` | **security invoker**, sehingga RLS `documents` yang menentukan hasil. Teks dipecah per kata, di-`unaccent`, lalu dicocokkan sebagai awalan (`kata:*`) terhadap vektor `simple` judul + keterangan + tag. Tahun = `doc_date` atau `created_at` (WIB) |
| `list_document_years` | — | invoker; daftar tahun dokumen yang terlihat |
| `get_document_download_url` | (klien: `storage.createSignedUrl` 300 s setelah SELECT document lolos RLS; unduhan memakai opsi `download` agar nama berkas asli dipakai. Pratinjau PDF diambil lewat URL bertanda tangan lalu ditampilkan dari `blob:` — CSP `frame-src blob:`) | |

### 2.7b Audit & peringatan keamanan
| RPC | Parameter | Siapa | Catatan |
|---|---|---|---|
| `list_audit_logs` | `p_actor_id?, p_table?, p_action?, p_from?, p_to?, p_limit? (≤100), p_before_created_at?, p_before_id?` | super_admin atau ketua_rw, aal2, peran fresh | Keyset `(created_at desc, id desc)`. Hanya mengembalikan **nama kolom yang berubah** (`changed_fields`), tidak pernah isi `old_data`/`new_data`, sehingga NIK/No. KK dan kontak tidak bisa bocor lewat halaman ini |
| `get_audit_filter_options` | — | sama | Aktor (maks 200), tabel, dan aksi dalam 90 hari terakhir |
| `list_security_alerts` | `p_days? (1–30, default 7)` | super_admin, aal2, peran fresh | Aturan anomali di `private.compute_security_alerts` (`05` §10), termasuk `bulk_export` dan `new_device` |
| `log_data_export` | `p_kind` (`residents_excel`/`finance_excel`/`finance_pdf`/`compliance_excel`/`compliance_pdf`), `p_row_count` (0–1.000.000) | peran pengurus aktif (fresh) | Dipanggil klien setiap unduhan Excel/PDF. Menulis `data_export_logs`; error `common.forbidden`, `export_log.invalid_kind`, `export_log.invalid_count` |

### 2.8 Voting
| RPC | Parameter | Siapa | Catatan |
|---|---|---|---|
| `save_poll` | ID draf, isi voting, opsi, audiens, jadwal, pengaturan hasil | pengurus berwenang | Buat draf atau ubah draf sendiri. Opsi terkunci setelah dibuka. |
| `open_poll` | `p_poll_id` | pembuat/sekretaris/ketua_rw/super_admin; cron (jika `auto_open`) | snapshot eligible units: mode `occupant` = unit dengan KK verified aktif di audiens; mode `owner` = unit di audiens yang punya pemilik berakun — yaitu `unit_owners.user_id` (pemilik non-penghuni) **atau**, bila tidak ada, kepala KK dari household `occupancy='owner'` (pemilik yang tinggal sendiri). Pemilih yang sah dihitung dengan aturan yang sama di `cast_vote` |
| `cast_vote` | `p_poll_id, p_option_ids uuid[], p_client_request_id` | lihat `05` §7 | |
| `my_vote_status` | `p_poll_id` → `{eligible, has_voted, voted_on, can_vote}` | warga | |
| `get_poll_results` | `p_poll_id` → `{options:[{id,label,votes,percent}], voted_units, eligible_units, participation_percent, quorum_met}` | audiens; syarat tampil `05` §7 | |
| `close_poll_early` / `cancel_poll` | `p_poll_id, p_reason` | pembuat, ketua_rw, super_admin | |
| `extend_poll` | `p_poll_id, p_closes_at` | pembuat, ketua_rw, super_admin | Waktu tutup baru harus lebih lambat dan voting masih terbuka. |
| `list_poll_comments` | `p_poll_id`, kursor opsional | pembaca voting | Menyertakan nama serta blok penulis jika tersedia. |
| `add_poll_comment` / `edit_poll_comment` | ID voting/komentar dan isi, ID komentar induk opsional untuk balasan | warga dengan rumah yang tercakup snapshot | Satu tingkat balasan. Penulis dapat mengubah komentar dalam lima menit. |
| `hide_poll_comment` | `p_comment_id, p_reason` | sekretaris, ketua_rw, super_admin | |
| `flag_poll_comment` | `p_comment_id` | warga | flag_count ≥ 3 → otomatis is_hidden menunggu moderasi |

### 2.9 Data pribadi & push perangkat
| RPC | Parameter | Hasil | Siapa | Catatan |
|---|---|---|---|---|
| `export_my_data` | — | `jsonb` | pengguna sendiri | **Maks 5 per jam per pengguna** (hitungan dari `audit_logs` `account.export`; lewat batas → `privacy_tools.export_rate_limited`, `detail` = detik hingga boleh lagi). Pembungkus tipis di atas `private.export_my_data_core()` yang menambahkan `login_devices`. Dipanggil oleh Edge Function `export-my-data`. Kolom eksplisit; tanpa NIK/No. KK, tanpa token kartu tamu/FCM, tanpa pilihan voting. Mencatat audit `account.export` |
| `anonymize_user_account` | `p_user_id` | `jsonb` ringkasan | **hanya service_role** (dipanggil `delete-my-account`) | Idempoten. `roles.last_super_admin` bila pengguna Admin Sistem terakhir |
| `register_device_token` | `p_token, p_platform (android/web/ios_pwa), p_app_version?` | `uuid` | pengguna sendiri | Upsert per token; token yang berpindah akun dipindahkan ke pemanggil dan diaktifkan lagi (`disabled_at = null`). `push.invalid_token` bila panjang di luar 20–4096 |
| `unregister_device_token` | `p_token` | — | pemilik token | Menghapus hanya token milik pemanggil |

### 2.9b Daftar berhalaman dan ringkasan (D47)
Semua `security invoker`: RLS peran pemanggil menentukan baris yang ada; `authenticated` saja (bukan `anon`).
| RPC | Parameter | Hasil | Catatan |
|---|---|---|---|
| `list_resident_directory` | `p_rt_id?, p_status?, p_search?, p_limit default 10 (1–500), p_offset default 0` | baris warga aktif + `total_count`; urut `full_name, id` | pencarian nama atau label rumah, `%` `_` `\` harfiah; tidak memuat NIK/KK |
| `get_resident_directory_summary` | — | `{residents, households, verified, pending}` | definisi kartu Daftar Warga |
| `get_bill_summary` | `p_period?, p_status?` | `{total, paid, unpaid_amount, pending}` | atas tagihan yang terlihat dan cocok dengan penyaring bulan dan status |
| `get_cash_tx_summary` | `p_account?, p_status?` | `{in_total, out_total, pending_count}` | jumlah `posted` per arah dan hitungan `pending_approval` |

Daftar lain (rumah, tagihan, transaksi kas, aset, vendor) memakai kueri tabel `range` + `count: 'exact'` langsung lewat RLS; notifikasi memakai kursor `(created_at, id)`.

### 2.10 Perumahan & Platform (D41, D42)
| RPC | Parameter | Hasil | Siapa | Error utama |
|---|---|---|---|---|
| `get_estate_public` | `p_slug` | `jsonb {slug, name, city, is_active}` atau `null` | **anon** + authenticated; slug divalidasi `^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$` | — |
| `get_my_estate_slug` | — | `text` (slug perumahan pemanggil; klaim, lalu `profiles.estate_id`) atau `null` | authenticated | — |
| `is_platform_admin` | — | `boolean` | authenticated | — |
| `platform_list_estates` | — | `table(id, slug, name, city, timezone, is_active, created_at, units_count, active_households_count)` — hanya jumlah | admin platform, **aal2** | `common.forbidden`, `auth.mfa_required` (keduanya `42501`) |
| `platform_create_estate` | `p_slug, p_name, p_city?, p_timezone default 'Asia/Jakarta'` | `jsonb {id, slug, name, city, timezone, is_active}`; mengisi default lewat `private.seed_estate_defaults`; `short_code` diturunkan dari slug (akhiran angka bila bentrok) | admin platform, aal2 | `platform.invalid_slug`, `platform.slug_reserved` (`22023`), `platform.slug_taken` (`23505`), `platform.invalid_estate` (nama/kota/zona waktu) |
| `platform_set_estate_active` | `p_estate_id, p_active` | `jsonb {id, is_active, deactivated_at}`; menaikkan `claims_version` profil perumahan itu | admin platform, aal2 | `common.not_found` |
| `platform_grant_first_admin` | `p_estate_id, p_user_id` | `jsonb {estate_id, user_id, granted}`; mengikat profil ke perumahan + peran `super_admin` | admin platform, aal2 | `platform.estate_has_admin`, `platform.user_in_other_estate` (`23505`), `platform.admin_cannot_be_estate_admin`, `common.not_found` |
| `platform_find_user_by_email` | `p_email` | `uuid` atau `null` | **hanya `service_role`** (dipakai Edge Function) | — |

Semua RPC `platform_*` menulis `audit_logs` (`rpc:platform_list_estates`, `rpc:platform_create_estate`, `rpc:platform_set_estate_active`, `rpc:platform_grant_first_admin`) dengan `estate_id` perumahan sasaran (null untuk daftar). Admin platform tidak punya `estate_id`, jadi tidak ada RPC/policy perumahan yang dapat dipakainya (`05` §3.4).

## 3. Edge Functions (Deno, `supabase/functions/*`)

| Fungsi | Auth | Input | Proses | Output |
|---|---|---|---|---|
| `invite-redeem` | JWT pengguna | `{code}` | normalisasi (uppercase, hapus spasi), rate limit (5 gagal/15 mnt per user & per IP), cari `units.invite_code_hash = sha256(code)`, set `profiles.estate_id`, catat `private.unit_claims(user_id, unit_id)` | `{unit_id, unit_label, rt_number, has_active_household}` |
| `panic-dispatch` | internal secret | `{event_id, stage}` | panggil `get_panic_dispatch_targets`, insert `panic_recipients` + `notifications(category='panic', priority='critical')`, ambil `device_tokens`, kirim FCM data message (Android: `priority:'high'`, `ttl:'120s'`, `data:{type:'panic', event_id, unit_label, panic_type, triggered_at}`; web: `webpush.headers.Urgency: high`) | `{sent, failed}`; tandai token UNREGISTERED `disabled_at` |
| `verify-payment-proofs` | internal secret | `{}` | `claim_proof_checks` → URL bertanda tangan bukti (10 menit) → `POST https://ai.sumopod.com/v1/chat/completions` (kunci dari Vault lewat klaim) → putusan di kode (`_shared/proofCheck.ts`) → `complete_proof_check`; coba ulang 2^n menit, maksimal 3 percobaan | `{processed}` |
| `send-push` | internal secret | `{notification_ids[]}` atau `{since}` | gabung per user → token aktif; hormati `notification_preferences`; batch FCM HTTP v1 (OAuth dari service account); bentuk pesan mengikuti `device_tokens.platform`: `web`/`ios_pwa` = webpush, `android` = aplikasi Flutter (blok `notification` + `channel_id` per kategori; kategori `panic` data-only dengan `event_id`, lihat `docs-mobile/07` §4); update `push_sent_at/push_error` | ringkasan |
| `visitor-pass-public` | publik + rate limit IP (60/mnt) | `GET ?token=` | cari pass by sha256; kembalikan field minimal | `{estate_name, visitor_name, block_code, valid_from, valid_until, status}` — frontend `/g/$token` merender QR dari URL saat ini |
| `visitor-retention` | internal secret | `POST` | Ambil foto kedaluwarsa dari antrean privat. Hapus lewat Storage API dan konfirmasi hanya setelah operasi berhasil. | jumlah foto dihapus |
| `attendance-retention` | internal secret (`verify_jwt=false`, perbandingan waktu-konstan) | `POST` | Sama dengan `visitor-retention` untuk foto absensi security > 6 bulan: `list_retired_attendance_photos` → `storage.remove` (hanya path berbentuk `estate/shift/uuid.ext`) → `finish_retired_attendance_photos`; maks 5 batch × 100 per panggilan | jumlah foto dihapus |
| `receipt-verify-public` | publik + rate limit | `GET ?code=` | cari `receipts.public_code` | `{estate_name, number, issued_at, total, status: valid|void}` |
| `export-my-data` | JWT | — | memanggil RPC `export_my_data()` dengan identitas pemanggil: profil, peran, data warga & KK (NIK/No. KK **tersamar**), tagihan rumah, pembayaran & kuitansi sendiri, notifikasi, kartu tamu, laporan, partisipasi voting **tanpa** pilihan, riwayat darurat, persetujuan. Mencatat `audit_logs(action='account.export')` | file JSON (`Content-Disposition: attachment`, tanpa penyimpanan di server) |
| `delete-my-account` | JWT + `{password}` (diperiksa ulang di server lewat `signInWithPassword`; pengguna ber-MFA wajib aal2) | `{password}` | **soft delete** sesuai `05` §9: RPC `anonymize_user_account` (service_role; anonimisasi profil & resident, hapus identitas private, device token, notifikasi; cabut peran; tutup KK yang kosong; batalkan kartu tamu aktif; menolak `roles.last_super_admin`), lalu `auth.admin.signOut(global)` dan `auth.admin.updateUserById(id, {ban_duration:'876000h', email:'deleted+<uuid>@invalid.local', password acak})` — **tanpa** `deleteUser` | 204; 401 `privacy_tools.wrong_password`; 403 `auth.mfa_required`; 409 `roles.last_super_admin` |
| `invite-staff` | JWT super_admin, aal2 (cek fresh) | `{email, full_name, phone?, roles:[{role, rt_id?}]}` | `auth.admin.inviteUserByEmail` (redirect ke `/atur-sandi` di **subdomain perumahan pengundang**: `siteUrlForEstate(slug)` di `_shared/site.ts`), buat `profiles(estate_id)`, insert `user_roles`; tolak email yang sudah terdaftar (akun di estate yang sama dapat diatur lewat manajemen peran) | `{user_id}` |
| `register-resident` | JWT, aal2 (`verify_jwt=true`; klaim `aal` diperiksa sebelum membuat akun, RPC memeriksa ulang) | `{unit_id, email, full_name, phone, occupancy}` | RPC `prepare_resident_registration` sebagai pemanggil → `auth.admin.createUser` (kata sandi acak yang dibuang, `email_confirm`, nonce di metadata) → RPC `finish_resident_registration` sebagai pemanggil; bila gagal setelah akun dibuat → `deleteUser`. Tidak ada log isi permintaan/token | `{user_id, token, expires_at}`; 403 `errors.forbidden`/`auth.mfa_required`; 404 `common.not_found`; 409 `resident.email_exists`/`resident.unit_has_household`/`resident.registration_pending`; 400 `resident.invalid_registration` |
| `resident-activate` | publik (`verify_jwt=false`) + token + rate limit 20/mnt/IP | POST `{action:'check', token}` atau `{action:'activate', token, password, consent_version}` (token di body, bukan URL) | `check`: `peek_resident_activation` (tidak menghabiskan token). `activate`: `consume_resident_activation(sha256(token))` lalu `auth.admin.updateUserById(password)`; gagal menyimpan kata sandi → `release_resident_activation` agar bisa dicoba lagi. Tidak ada log isi permintaan | `{valid}` / `{email}`; 410 `resident.activation_invalid`; 422 `auth.weak_password`; 429 `common.rate_limited` |
| `platform-invite-admin` | JWT admin platform, **aal2** (`verify_jwt=true`; klaim `aal` diperiksa sebelum membuat akun, RPC memeriksa ulang) | `{estate_id, email, full_name}` | validasi; tolak bila perumahan sudah punya Admin Sistem (`409 platform.estate_has_admin`); `auth.admin.inviteUserByEmail` dengan `redirectTo = https://<slug>.<PUBLIC_BASE_DOMAIN>/atur-sandi` (akun yang sudah ada dan belum terikat perumahan dipakai ulang sehingga percobaan gagal bisa diulang); lalu RPC `platform_grant_first_admin` **sebagai pemanggil** | `{user_id, invited}`; 403 `errors.forbidden`/`auth.mfa_required`; 404 `common.not_found`; 409 `platform.estate_has_admin`/`platform.email_exists` |
| `admin-signout-user` | JWT super_admin aal2 | `{user_id}` | `auth.admin.signOut` semua sesi | 204 |
| `payment-webhook` (Fase 5) | signature provider | payload | verifikasi signature, simpan `payment_gateway_events` (idempoten), approve payment via RPC internal | 200 |
| `create-gateway-invoice` (Fase 5) | JWT | `{bill_ids}` | buat payment `pending` method gateway, panggil API provider | `{redirect_url}` |

`_shared/site.ts` menentukan origin tautan email: `PUBLIC_BASE_DOMAIN` (mis. `satupagar.web.id` → `https://<slug>.satupagar.web.id`; `localhost:5173` → `http://<slug>.localhost:5173`), lalu `PUBLIC_SITE_URL` (satu origin tetap), lalu default lokal `http://127.0.0.1:4173`. Slug tidak valid selalu ditolak. `_shared/platform.ts`: validasi body dan pemetaan error konsol platform.

`_shared/`: `supabaseAdmin()` (service role), `requireInternalSecret(req)`, `fcm.ts` (token OAuth di-cache 50 mnt, `sendToTokens(tokens, message)` dengan pembagian 500), `cors.ts`, `rateLimit(key, limit, windowSec)` (tabel `private.rate_limits`).

## 4. Cron (pg_cron)

> pg_cron berjalan dalam **UTC**. Jam WIB = UTC+7. Job "tanggal 1 pukul 00:05 WIB" dijadwalkan harian `5 17 * * *` UTC dan fungsi memeriksa `(now() at time zone estates.timezone)::date` adalah tanggal 1 (idempoten). Setiap job membungkus kerja dalam `private.run_job(name, fn)` yang mencatat `job_runs`.

| Job | Ekspresi (UTC) | Aksi |
|---|---|---|
| `generate_monthly_bills` | `5 17 * * *` | per estate: `private.run_auto_issue_for_estate(estate, tanggal lokal)` → bila `ipl_auto_issue` dan tanggal lokal = `ipl_issue_day` → `generate_monthly_bills(estate, bulan tanggal itu)` lalu `apply_unit_credits` |
| `proof_check_dispatch` | `* * * * *` | `private.request_proof_check_dispatch()`: bila ada pengecekan jatuh tempo, panggil Edge Function `verify-payment-proofs` (Vault kosong dicatat di `job_runs`) |
| `billing_reminders` | `0 1 * * *` (08:00 WIB) | notifikasi H-3, H0, tanggal 20 (tunggakan); `private.run_billing_reminders_for_estate` per perumahan aktif |
| `panic_watchdog` | `5 seconds` | tahap neighbors (`now() >= cancel_window_ends_at` & `neighbors_notified_at is null` & status active/acknowledged), escalation (`active` & `now() >= triggered_at + escalation_seconds` & `escalated_at is null`), resend initial jika tidak ada recipients 15 s, resend push ke security belum `seen_at` (maks 3×) → `net.http_post` ke `panic-dispatch` |
| `panic_browser_watchdog` | `5 seconds` | Jalur web mengisi penerima dan notifikasi di aplikasi langsung. Job memproses tetangga, eskalasi, dan percobaan ulang awal bila belum ada penerima. Pengiriman ulang push menunggu integrasi FCM. |
| `publish_due_announcements` | `* * * * *` | scheduled → published (+fanout), expired → archived |
| `visitor_housekeeping` | `*/5 * * * *` | pass `active` lewat `valid_until` → `expired`; `awaiting_host` lewat deadline → notifikasi security |
| `asset_loans_overdue` | `*/15 * * * *` | borrowed & `end_at < now()` → overdue + notif |
| `security_absent_check` | `*/15 * * * *` | scheduled & `end_at < now()` & tanpa check_in → absent |
| `event_reminders` | `*/15 * * * *` | H-1 & 1 jam (penanda di `private.sent_reminders(entity_id = event_id, user_id, kind)`) |
| `generate_series_events` | `0 19 * * *` (02:00 WIB) | instance s/d +90 hari |
| `open_close_polls` | `* * * * *` | draft dengan `opens_at <= now()` & ditandai `auto_open` → open; open & `closes_at <= now()` → closed + notif hasil |
| `flush_ballot_buffer` | `*/10 * * * *` | `insert into poll_ballots select … from private.ballot_buffer order by random(); delete …` (satu transaksi) |
| `maintenance_schedule_tickets` | `0 20 * * *` | `private.run_maintenance_schedule_tickets`: jadwal jatuh tempo ≤ lead_days → tiket `open` (unique cegah ganda; vendor/penanggung jawab yang tidak valid dikosongkan) + notifikasi sekretaris & penanggung jawab; `next_due_date` dimajukan (kelipatan interval dari tanggal asal) saat tiket selesai **atau** dibatalkan |
| `vendor_contract_reminders` | `10 1 * * *` | `private.run_vendor_contract_reminders`: kontrak aktif yang berakhir dalam `reminder_days` (default 30) → notifikasi sekali ke sekretaris & ketua_rw (`reminder_sent_at`, direset saat tanggal berakhir diubah); kontrak lewat tanggal ditandai `expired` |
| `visitor_data_retention` | `40 20 1 * *` | `private.anonymize_visitor_logs`: per perumahan (termasuk nonaktif) anonimisasi log/kartu tamu > 12 bulan |
| `job_runs_retention` | `40 21 * * 0` | `private.purge_old_job_runs`: hapus `job_runs` > 90 hari |
| `data_retention` | `30 20 1 * *` | `private.run_data_retention()`: anonimisasi warga pindah > 12 bulan (`04` §22) dan koordinat panic > 3 tahun |
| `attendance_photo_retirement` | `15 20 * * *` | `private.retire_attendance_photos()`: shift berakhir > 6 bulan → path foto dikosongkan dan masuk antrean hapus (`job_runs.job_name='attendance_photo_retention'`) |
| `attendance_photo_retention` | `50 20 * * *` | `private.request_attendance_photo_retention()`: bila antrean tidak kosong dan Vault berisi `supabase_project_url` + `internal_function_secret`, memanggil Edge Function `attendance-retention` lewat `pg_net` |
| `login_device_scan` | `*/5 * * * *` | `private.scan_login_devices()`: sesi `auth.sessions` baru → `private.login_devices`; sidik baru pada akun pengurus/security/super_admin → baris alarm + notifikasi `security.new_device` ke pemilik akun (kategori `system`, prioritas `high`, tautan `/akun/keamanan`). Mencatat `job_runs` hanya saat ada notifikasi |
| `security_alerts` | `*/30 * * * *` | `private.run_security_alerts()`: hitung anomali (lima aturan awal + `bulk_export` + `new_device`) hari ini dan kemarin per estate; kirim notifikasi `security.alert` (kategori `system`, prioritas `high`, tautan `/admin/audit`) ke setiap super_admin aktif. Idempoten per (alert, penerima) lewat `private.sent_reminders` |
| `cleanup_notifications` | `0 21 * * 0` | hapus > 6 bulan; hapus `private.idempotency_keys` > 24 jam |

**Isolasi antar-perumahan dalam cron (migration `20261216010300`).** Job yang menelusuri perumahan atau baris semua perumahan tidak lagi berjalan sebagai satu unit kerja: tiap perumahan (`generate_monthly_bills`, `billing_reminders`, `security_alerts`, `visitor_housekeeping`, `visitor_data_retention`) atau tiap baris (`publish_due_announcements`, `vendor_contract_reminders`, `maintenance_schedule_tickets`, `event_reminders`, `open_close_polls`, `generate_series_events` jalur cron, `panic_browser_watchdog`, `security_absent_check`, `asset_loans_overdue`, `login_device_scan`) berjalan di blok `begin … exception when others` (savepoint). Kegagalan satu unit di-rollback sendiri, dicatat `private.log_estate_job_failure(job, estate_id, error)` ke `job_runs` (status `failed`, `estate_id` terisi, maks satu baris per job+perumahan+pesan per 30 menit), dan unit lain tetap commit. Baris run utama menjadi `failed` dengan `error = 'N estate(s) failed; see job_runs rows with estate_id'`. Perilaku satu perumahan sehat tidak berubah. Tagihan bulanan, pengingat tagihan, dan peringatan keamanan hanya untuk `estates.is_active`; retensi data mencakup semua perumahan. Catatan: perumahan yang gagal pada tanggal terbitnya tidak dicoba ulang otomatis; jalankan ulang `generate_monthly_bills(estate, period)` (idempoten) setelah penyebabnya diperbaiki.

## 5. Katalog Notifikasi

| Kode | Kategori | Penerima | Judul (id) | Link | Push |
|---|---|---|---|---|---|
| `household.submitted` | system | ketua_rt RT | "KK baru menunggu verifikasi — {unit}" | `/admin/warga/verifikasi` | ya |
| `household.verified` / `.rejected` | system | pengaju | "Data keluarga terverifikasi" / "Data keluarga perlu diperbaiki" | `/keluarga` | ya |
| `bill.issued` | billing | anggota unit + penanggung | "Tagihan IPL {bulan} terbit — {Rp}" | `/tagihan` | ya |
| `bill.due_soon` / `.due_today` / `.overdue` | billing | sama | "IPL jatuh tempo {tgl}" / "Tunggakan {n} bulan" | `/tagihan` | ya (tak bisa dimatikan) |
| `payment.submitted` | payment | bendahara | "{n} pembayaran menunggu verifikasi" (digabung per jam) | `/admin/tagihan/verifikasi` | ya |
| `payment.approved` / `.rejected` | payment | pengirim + anggota unit | "Pembayaran diterima" / "Pembayaran ditolak: {alasan}" | `/tagihan/riwayat` | ya |
| `cash.approval_needed` | payment | ketua_rw | "Pengeluaran {Rp} perlu persetujuan" | `/admin/kas/transaksi` | ya |
| `panic.alert` | panic | per tahap | "🚨 DARURAT {jenis} — {unit}" | `/security/panic/{id}` atau `/darurat/{id}` | **critical** |
| `panic.acknowledged` / `.cancelled` / `.resolved` | panic | pengirim + penerima | | | ya |
| `announcement.published` | announcement | audiens | "{judul}" | `/info/{id}` | otomatis saat tayang sesuai preferensi penerima |
| `visitor.arrived` | visitor | anggota unit | "Tamu Anda {nama} sudah masuk ({jam})" | `/tamu` | ya |
| `visitor.awaiting` | visitor | anggota unit | "Ada tamu: {nama}. Izinkan masuk?" (aksi Izinkan/Tolak) | `/tamu/{log}` | high |
| `report.status_changed` | report | pelapor | "Laporan Anda: {status}" | `/lapor/{id}` | ya |
| `report.created` | report | ketua_rt / koord. security | "Laporan baru: {judul}" | `/admin/laporan/{id}` | ya |
| `loan.*` | loan | peminjam / pengurus | disetujui/ditolak/terlambat | `/aset/pinjaman` | ya |
| `event.created` | event | warga aktif dan terverifikasi pada audiens semua/RT | "Kegiatan warga baru" atau "Kegiatan rutin baru" | `/kegiatan/{id}` | sesuai preferensi |
| `event.reminder` | event | RSVP hadir / undangan | "Besok: {judul} {jam}" | `/kegiatan/{id}` | ya |
| `poll.opened` / `.closed` | poll | eligible | "Voting dibuka: {judul}" / "Hasil voting: {judul}" | `/voting/{id}` | ya |
| `shift.reminder` / `.swap_*` / `.absent` | security | petugas / koordinator | | `/security/jadwal` | ya |
| `role.changed` | system | pengguna | "Peran Anda diperbarui" | (paksa refresh sesi) | ya |
| `security.alert` | system | super_admin | anomali audit (`05` §10) | `/admin/audit` | ya |

Teks lengkap di `src/locales/id.json` → `notifications.<kode>.title/body`. Edge/DB menyimpan `title/body` yang sudah dirender (bahasa Indonesia) agar push tidak bergantung klien.

## 6. Realtime Channels
| Channel | Sumber | Filter | Konsumen |
|---|---|---|---|
| `panic:{estate_id}` | postgres_changes `panic_events` (INSERT, UPDATE) | `estate_id=eq.{id}` (RLS membatasi) | security home, pengurus, layar status pengirim |
| `visitors:{estate_id}` | `visitor_logs` UPDATE/INSERT | `estate_id=eq.{id}` | security (status menunggu), warga (permintaan izin) |
| `notifications:{user_id}` | `notifications` INSERT | `user_id=eq.{uid}` | badge lonceng, toast |

## 7. Kode Error (i18n key)
Format: `<domain>.<kode>`. Daftar awal (tambahkan saat membuat RPC baru, beserta teks di `id.json`):
`common.not_found`, `common.forbidden`, `common.invalid_input`, `common.rate_limited`, `auth.mfa_required`, `invite.invalid_code`, `invite.locked`, `invite.expired`, `invite.used`, `invite.resident_has_account`, `household.already_pending`, `household.not_pending`, `household.head_required`, `household.delegate_not_adult`, `residents.nik_duplicate`, `residents.head_change_requires_rt`, `identity.invalid_format`, `identity.forbidden`, `identity.rate_limited`, `billing.bill_not_payable`, `billing.payment_not_pending`, `billing.self_review_forbidden`, `billing.amount_mismatch`, `billing.period_closed`, `finance.insufficient_permission`, `finance.period_has_pending`, `asset.unavailable`, `asset.max_days_exceeded`, `panic.rate_limited`, `panic.not_active`, `panic.cancel_reason_required`, `visitor.pass_invalid`, `visitor.pass_expired`, `visitor.pass_used`, `visitor.not_awaiting`, `poll.not_open`, `poll.not_eligible`, `poll.already_voted`, `poll.too_many_choices`, `roles.last_super_admin`, `rbac.invalid_name`, `rbac.invalid_description`, `rbac.invalid_base_roles`, `rbac.super_admin_not_allowed`, `rbac.name_taken`, `rbac.too_many_roles`, `rbac.rt_required_for_holders`, `rbac.user_not_found`, `rbac.rt_required`, `rbac.invalid_rt`, `rbac.rt_not_allowed`, `rbac.managed_by_estate_role`, `rbac.protected_role`, `rbac.protected_path`, `rbac.invalid_path`, `rbac.too_many_denies`, `shift.outside_window`, `shift.overlap`, `platform.invalid_slug`, `platform.slug_reserved`, `platform.slug_taken`, `platform.invalid_estate`, `platform.estate_has_admin`, `platform.user_in_other_estate`, `platform.email_exists`, `platform.admin_cannot_be_estate_admin`, `platform.admin_has_estate`, `platform.invalid_invite`, `platform.invite_failed`, `resident.invalid_registration`, `resident.email_exists`, `resident.unit_has_household`, `resident.registration_pending`, `resident.registration_expired`, `resident.already_active`, `resident.register_failed`, `resident.activation_invalid`, `resident.activate_failed`, `auth.weak_password`.

## 8. Tabel Private Tambahan (schema `private`, tanpa akses API)
```sql
create table private.unit_claims (user_id uuid, unit_id uuid, claimed_at timestamptz default now(), primary key (user_id, unit_id));
create table private.idempotency_keys (key uuid primary key, user_id uuid not null, rpc text not null, result jsonb, created_at timestamptz default now());
create table private.rate_limits (key text, window_start timestamptz, count int, primary key (key, window_start));
create table private.ballot_buffer (id uuid primary key default gen_random_uuid(), poll_id uuid not null, option_id uuid not null);
create table private.sent_reminders (entity_id uuid, user_id uuid, kind text, sent_at timestamptz default now(), primary key (entity_id, user_id, kind));
-- Pendaftaran warga oleh pengurus (D63): private.resident_registrations_pending, private.resident_activations (lihat 04 §5.x)
```

## 9. RPC Direktori & Data Aman untuk Warga (§2.9)
View `security_invoker` tidak bisa membuka data yang RLS-nya tertutup, jadi kebutuhan berikut dilayani RPC `security definer` yang mengembalikan kolom aman saja:

| RPC | Hasil | Siapa |
|---|---|---|
| `get_display_names(p_user_ids uuid[])` | `[{user_id, full_name, avatar_path}]` — hanya pengguna se-estate, maks 200 id | semua authenticated dalam estate |
| `list_cameras()` | kamera aktif: warga → hanya `visibility='public'` tanpa `device_serial`; BOARD/security → semua | semua |
| `get_on_duty_security()` | `[{full_name, post_name, start_at, end_at}]` | semua (beranda warga) |
| `search_units(p_query, p_limit)` | lihat §2.1 (memakai `units` + `households` + `residents` internal) | BOARD, security |
