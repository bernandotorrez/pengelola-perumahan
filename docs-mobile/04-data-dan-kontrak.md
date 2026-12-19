# 04 — Data & Kontrak untuk Mobile

Dokumen induk: [`docs/04-database-schema.md`](../docs/04-database-schema.md) dan [`docs/05-security.md`](../docs/05-security.md) §4. **Mobile tidak memerlukan tabel domain baru.** Semua baris tetap punya `estate_id`, semua akses lewat RLS, uang `bigint`, waktu `timestamptz`.

## 1. Tabel & RPC yang sudah mendukung mobile

| Kebutuhan mobile | Sudah ada | Catatan |
|---|---|---|
| Token push Android | `public.device_tokens` (`platform` enum `android`), RPC `register_device_token`, `unregister_device_token` | RLS: hanya milik sendiri (`docs/05` §4) |
| Kotak notifikasi | `public.notifications`, RPC `mark_notification_read`, `mark_all_notifications_read`, Realtime `notifications:{user_id}` | `category`, `priority`, `link` dipakai untuk kanal & navigasi |
| Preferensi push | `public.notification_preferences` (`panic`, `billing` tidak bisa dimatikan) | |
| Versi minimum (setelah login) | `public.app_config` (`min_android_version_code`, `latest_android_version`) | Dibaca `authenticated`. Sebelum login aplikasi memakai Worker `/v1/app/config` |
| Perumahan & status | RPC `get_my_estate_slug`, `get_estate_public` | D41/D42 |
| Penolakan halaman | RPC `get_page_access_overrides` | D43, menyempitkan menu |
| Semua fitur | RPC & tabel di `docs/07` §2 | tidak ada RPC khusus mobile |

## 2. Perubahan backend yang dibutuhkan (kecil)

| ID | Perubahan | Di mana | Tugas |
|---|---|---|---|
| C1 | ✅ Tambah `android.notification.channel_id` pada payload FCM sesuai kategori (`panic`→`panic_v1`, `visitor`/`security`→`security_v1`, `billing`/`payment`→`billing_v1`, lainnya→`general_v1`) | `supabase/functions/_shared/fcm.ts` (`buildAndroidFcmBody`) | TM1.05 |
| C2 | ✅ Untuk token `platform='android'` dan kategori `panic`: kirim **data-only** (tanpa blok `notification`; `title`, `body`, `type='panic'`, `event_id` di `data`), `android.priority=HIGH`, `ttl=120s`. Token `web`/`ios_pwa` tetap menerima bentuk lama | `send-push` memilih bentuk dari `device_tokens.platform` | TM1.05 |
| C3 | Isi `app_config` dengan `min_android_version_code` dan `latest_android_version` (seed + migration data, bukan edit migration lama) | migration baru | TM0.07 |
| C4 | (Opsional) kolom `device_tokens.app_flavor text check (app_flavor in ('staging','prod'))` agar token staging tidak tercampur saat satu Firebase dipakai dua flavor. **Tidak perlu** bila staging dan prod memakai proyek Supabase & Firebase terpisah (disarankan) | — | tidak dijadwalkan |

Alarm panic tidak punya Edge Function sendiri di kode saat ini: `private.dispatch_panic_browser_stage` membuat baris `notifications` (kategori `panic`, prioritas `critical`, `data.event_id`) lalu memanggil `private.request_push_dispatch()`, dan `send-push` mengirimnya segera. Fungsi `panic-dispatch` di `docs/07` adalah rancangan yang belum ada; kontrak di sini tidak bergantung padanya.

Setiap perubahan Supabase mengikuti aturan repo: migration baru (tidak mengedit yang lama), pgTAP bila menyentuh RLS/RPC, tipe di-generate ulang, catatan di `docs/CHANGELOG-DOCS.md`.

Kontrak kanal tunggal ada di tiga tempat yang harus sama: `workers/edge/src/channels.ts`, `supabase/functions/_shared/fcm.ts` (setelah C1), dan `mobile/lib/core/notifications/channels.dart`. Test di ketiganya memeriksa ID dan pola.

## 3. Model data di Dart

- Tipe baris dibuat dari skema: jalankan `supabase gen types typescript` (sudah ada) lalu konversi bagian yang dipakai ke kelas `freezed` secara manual per fitur. Bila jumlahnya besar, tambahkan skrip `scripts/gen-dart-models.mjs` yang membaca `src/lib/database.types.ts` (tugas TM0.09).
- Nominal: `int` (Dart 64-bit di Android) — dari JSON PostgREST `bigint` datang sebagai angka; jangan pernah `double`.
- Waktu: parse ISO 8601 UTC → `DateTime.utc`, tampilkan dengan zona `estates.timezone`.
- Enum Postgres → `enum` Dart dengan nilai `unknown` sebagai cadangan agar nilai baru dari server tidak membuat aplikasi crash.

## 4. Kontrak payload push (Android)

### 4.1 Notifikasi biasa (semua kategori kecuali panic)

```json
{
  "message": {
    "token": "<fcm token>",
    "notification": { "title": "Tagihan IPL Desember 2026 terbit — Rp 150.000", "body": "Jatuh tempo 10 Des 2026" },
    "data": {
      "notification_id": "<uuid notifications.id>",
      "category": "billing",
      "channel_id": "billing_v1",
      "link": "/tagihan",
      "priority": "normal"
    },
    "android": {
      "priority": "NORMAL",
      "ttl": "86400s",
      "notification": { "channel_id": "billing_v1", "sound": "default" }
    }
  }
}
```

Prioritas `high`/`critical` → `android.priority = "HIGH"`, `ttl = "120s"`.

### 4.2 Alarm panic (data-only)

```json
{
  "message": {
    "token": "<fcm token>",
    "data": {
      "type": "panic",
      "notification_id": "<uuid>",
      "event_id": "<uuid panic_events.id>",
      "category": "panic",
      "channel_id": "panic_v1",
      "priority": "critical",
      "title": "Sinyal darurat",
      "body": "Sinyal darurat dari rumah C-12. Buka detail untuk melihat status.",
      "link": "/security/panic/<uuid>"
    },
    "android": { "priority": "HIGH", "ttl": "120s" }
  }
}
```

`type = "panic_test"` dipakai push uji (Worker) dan ditampilkan sebagai "UJI ALARM", tanpa membuka kejadian.

### 4.3 Aturan penerima
- Aplikasi mengabaikan `data.type` yang tidak dikenal (tetap tampilkan notifikasi biasa bila ada `notification`).
- `link` selalu path relatif dalam aplikasi; aplikasi menolak URL absolut di `link` (mencegah notifikasi membuka situs asing).
- `notification_id` dipakai untuk menandai dibaca dan mencegah tampil ganda (simpan 200 ID terakhir yang sudah ditampilkan).
