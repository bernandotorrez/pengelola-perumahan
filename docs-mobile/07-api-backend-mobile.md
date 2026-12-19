# 07 — API & Backend untuk Mobile

Dokumen induk: [`docs/07-api-backend.md`](../docs/07-api-backend.md). Katalog RPC, Edge Function, cron, kode error, dan Realtime di sana adalah kontrak yang sama untuk Flutter. Di sini: peta pemakaian per layar, API Worker `satupagar-edge`, dan perubahan pengirim push.

## 1. Prinsip (sama dengan web)
- Baca sederhana → PostgREST (`supabase.from('bills').select(...)`) dengan RLS.
- Tulis multi-tabel / ubah status → RPC (`supabase.rpc('submit_payment', params: {...})`).
- Rahasia / pihak ketiga / publik → Edge Function (`supabase.functions.invoke('invite-redeem', body: {...})`).
- Hal khusus aplikasi native di edge → Worker `satupagar-edge` (§3).
- Error RPC berupa kunci l10n (`P0001` + `message`), dipetakan sama dengan web.

## 2. Peta layar → panggilan Supabase

| Layar (rute) | Panggilan |
|---|---|
| Masuk, lupa sandi, atur sandi | `auth.signInWithPassword`, `auth.resetPasswordForEmail(redirectTo: https://<slug>.satupagar.web.id/atur-sandi)`, `auth.updateUser`; aktivasi akun dari pengurus: Edge Fn `resident-activate` |
| Kode MFA | `auth.mfa.listFactors`, `auth.mfa.challenge`, `auth.mfa.verify` |
| Kode rumah | Edge Fn `invite-redeem` → `refreshSession` |
| Beranda warga `/` | `get_bill_summary`, `get_unit_balance`, `get_on_duty_security`, pengumuman terbaru (`announcements` select), kegiatan terdekat |
| Tagihan `/tagihan` | `bills` select (RLS), `get_arrears`, `list_installment_overview` |
| Bayar `/tagihan/bayar` | `get_bill_destinations`, Storage `payment-proofs` upload, `submit_payment`, `create_advance_bills`, `cancel_advance_bill` |
| Kuitansi `/kuitansi/:id` | `receipts` select; verifikasi publik tetap di web |
| Keluarga `/keluarga` | `households`, `residents` select; `submit_household`, `resubmit_household`, `create_household_invite`, `accept_household_invite`; identitas hanya lewat `set_resident_identity` / `reveal_resident_identity` |
| Pengumuman, kegiatan | `announcements`, `mark_announcement_read`, `events`, `rsvp_event`, `list_clubs`, `join_club`, `leave_club` |
| Tamu `/tamu` | `create_visitor_pass`, `cancel_visitor_pass`, `get_my_visitor_code`, `get_my_visitor_manual_code`, `visitor_host_decide` |
| Darurat `/darurat` | `trigger_panic`, `set_panic_type`, `cancel_panic`, `get_panic_event`, `list_panic_events`, Realtime `panic:{estate_id}` |
| Security beranda | `get_on_duty_security`, `security_check_in`, `security_check_out` (selfie ke `security-attendance`), `list_inside_visitors`, `get_security_roster` |
| Security panic `/security/panic/:id` | `get_panic_event`, `mark_panic_seen`, `acknowledge_panic`, `join_panic_response`, `resolve_panic` |
| Security scan | `preview_visitor_entry`, `visitor_check_in`, `visitor_check_out`, `visitor_walk_in`, `visitor_courier`, `visitor_manual_entry`, `visitor_security_decide` |
| Jadwal security | `get_security_roster`, `request_shift_swap`, `respond_shift_swap` |
| Laporan, aset, UMKM, voting, CCTV | `create_report`, `list_reports`, `request_asset_loan`, `get_asset_availability`, `list_active_ads`, `cast_vote`, `my_vote_status`, `get_poll_results`, `list_cameras` |
| Notifikasi | `notifications` select (keyset), `mark_notification_read`, `mark_all_notifications_read`, `notification_preferences` upsert, Realtime `notifications:{user_id}` |
| Pengurus cepat | `approve_payment`, `reject_payment`, `request_proof_recheck`, `list_pending_approvals`, `decide_approval_request`, `verify_household`, `get_admin_dashboard_summary` |
| Akun | `register_device_token`, `unregister_device_token`, Edge Fn `export-my-data`, `delete-my-account` |

Nama RPC di atas diambil dari migration yang ada; parameter lengkap di `docs/07` §2. Bila RPC berubah, generate ulang tipe dan perbarui model Dart dalam PR yang sama.

## 3. API `satupagar-edge` (Cloudflare Worker, TypeScript)

Kode: [`workers/edge`](../workers/edge/README.md). Base URL: `https://edge.satupagar.web.id` (prod), `https://edge-staging.satupagar.web.id` (staging), atau alamat `*.workers.dev` sebelum domain dipasang. Semua respons JSON UTF-8. Error: `{ "error": "<kunci>" }`.

### 3.1 `GET /healthz`
Publik. `200 {"ok": true, "env": "production"}`.

### 3.2 `GET /v1/app/config`
Publik, dipanggil sebelum login. `Cache-Control: public, max-age=300`.

```json
{
  "min_android_version_code": 12,
  "latest_android_version_code": 15,
  "latest_android_version_name": "1.3.0",
  "play_store_url": "https://play.google.com/store/apps/details?id=id.satupagar.app",
  "maintenance": null,
  "notification_channels_version": 1
}
```

- `maintenance`: `null` atau `{"message": "..."}`.
- Nilai diatur lewat `vars` di `wrangler.jsonc` lalu `wrangler deploy` (perubahan sampai ke aplikasi ≤ 5 menit karena cache).
- Aplikasi: gagal/timeout 3 s → lanjut normal (gagal-terbuka); `versionCode < min` → layar perbarui.

### 3.3 `POST /v1/push/test`
Header `Authorization: Bearer <access token Supabase pengguna>`. Body (opsional, ≤ 1 KB):

```json
{ "channel": "panic" | "security" | "billing" | "general" }
```

Kosong → `general`. Proses: validasi JWT ke `GET {SUPABASE_URL}/auth/v1/user` → batas 3 per 10 menit per pengguna (KV) → ambil token Android aktif **milik pemanggil** dari `device_tokens` dengan JWT pemanggil (RLS) → kirim satu push uji per token di kanal yang diminta → token mati (`UNREGISTERED`/`NOT_FOUND`) dihapus lewat RPC `unregister_device_token`.

| Status | Body | Arti |
|---|---|---|
| 200 | `{"channel":"billing_v1","sent":2,"failed":0,"removed":0}` | terkirim |
| 400 | `{"error":"common.invalid_input"}` | kanal tidak dikenal / body rusak / > 1 KB |
| 401 | `{"error":"auth.unauthorized"}` | tanpa/invalid JWT |
| 405 | `{"error":"common.method_not_allowed"}` | |
| 409 | `{"error":"push.no_device"}` | belum ada token Android aktif |
| 429 | `{"error":"common.rate_limited"}` | lebih dari 3 dalam 10 menit |
| 502 | `{"error":"common.upstream"}` / `{"error":"push.provider_error"}` | Supabase / Google bermasalah |
| 503 | `{"error":"common.not_configured"}` / `{"error":"push.not_configured"}` | secret belum diisi |

Kanal `panic` dikirim data-only dengan `type = "panic_test"` (judul "UJI ALARM DARURAT"); aplikasi menampilkannya seperti alarm sungguhan tetapi tanpa membuka kejadian.

Tambahkan kunci baru ke `lib/l10n/app_id.arb`: `push.no_device`, `push.not_configured`, `push.provider_error`, `common.method_not_allowed`, `common.upstream`, `common.not_configured`, `auth.unauthorized`.

### 3.4 Yang sengaja **tidak** ada di Worker
- Pengiriman push sungguhan (tetap `send-push` di Supabase; alarm panic juga lewat jalur ini).
- Endpoint yang membaca data pengguna lain atau butuh `service_role`.
- Webhook payment gateway Fase 5 (butuh `service_role` → tetap Edge Function `payment-webhook`).

## 4. Pengirim push di Supabase (TM1.05, sudah dikerjakan)

`supabase/functions/_shared/fcm.ts`:
1. `androidChannelForCategory(category)` dan tabel `ANDROID_CHANNELS` (ID, `dataOnly`, `urgent`); `fcm.test.ts` membandingkannya dengan `workers/edge/src/channels.ts` dan gagal bila berbeda.
2. `PushMessage` menerima `platform` (nilai `device_tokens.platform`) dan `eventId`.
3. `buildFcmBody` memilih bentuk: `android` → `buildAndroidFcmBody`, selain itu → `buildWebFcmBody` (bentuk lama, tidak berubah).
4. Bentuk Android: kategori biasa membawa blok `notification` + `android.notification.channel_id` + `data.channel_id`; `panic` data-only (`type`, `title`, `body`, `event_id`) dengan `android.priority = HIGH`, `ttl = 120s`.

`send-push` membaca `notifications.data` (untuk `event_id`, hanya bila berbentuk UUID) dan meneruskan `device.platform` ke `sendFcmMessage`.

Uji: kirim notifikasi kategori `billing` ke HP staging saat aplikasi ditutup, HP harus bergetar dengan pola `billing_v1`. Belum dicoba di perangkat; yang sudah teruji adalah bentuk payload (Vitest) dan kontrak ID kanal.
