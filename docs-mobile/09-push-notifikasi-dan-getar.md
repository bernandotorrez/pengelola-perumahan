# 09 — Push Notifikasi & Getar (Android)

Jawaban untuk permintaan pengguna: **"saat ada push notif, HP sekalian getar"** — **bisa**, dan dirancang begini:

1. Aplikasi membuat **4 kanal notifikasi** saat pertama dibuka. Setiap kanal punya pola getar sendiri.
2. Server (Supabase `send-push`, `panic-dispatch`, dan Worker push uji) menyebut kanal di setiap pesan (`android.notification.channel_id`).
3. Android yang menampilkan notifikasi dan menggetarkan HP sesuai kanal, **walau aplikasi tertutup**.
4. Alarm darurat memakai data message: aplikasi sendiri yang menampilkan alarm layar penuh, suara alarm, dan getar **berulang sampai disentuh**.

## 1. Batasan yang perlu diketahui pengurus

| Kondisi HP | Notifikasi biasa | Alarm darurat (`panic_v1`) |
|---|---|---|
| Mode dering normal | bunyi + getar | sirene + getar berulang |
| Mode getar | getar saja | getar berulang; sirene tetap berbunyi lewat jalur audio alarm (`USAGE_ALARM`) |
| Mode senyap | umumnya tanpa bunyi & tanpa getar (aturan Android/merek HP) | sirene lewat jalur alarm umumnya tetap berbunyi; uji per model di §8 |
| Jangan Ganggu (DND) aktif | ditahan | ditahan, **kecuali** petugas memberi akses DND dan kanal disetel menembus DND (§7) |
| Pengguna mematikan getar kanal di Setelan | tidak bergetar (pilihan pengguna, tidak bisa dipaksa) | aplikasi menampilkan banner peringatan |
| Aplikasi di-*Force Stop* dari Setelan | tidak menerima push sampai dibuka lagi (aturan Android) | sama; onboarding security menjelaskan ini |
| HP merek dengan penghemat baterai agresif (Xiaomi/HyperOS, Oppo/ColorOS, Vivo, Realme) | bisa terlambat saat aplikasi "dibersihkan" | perlu izin "Mulai otomatis" + tanpa batasan baterai (panduan per merek di onboarding) |

Pola getar **dibekukan Android** saat kanal pertama kali dibuat di HP. Mengubah pola = membuat kanal baru dengan ID baru (`billing_v2`) dan menghapus yang lama (`deleteNotificationChannel('billing_v1')`), lalu menaikkan `CHANNELS_VERSION` di Worker dan Edge Function.

## 2. Kanal (kontrak tunggal)

Harus sama di `workers/edge/src/channels.ts`, `supabase/functions/_shared/fcm.ts` (setelah TM1.05), dan `mobile/lib/core/notifications/channels.dart`.

| ID | Nama di Setelan | Importance | Pola getar (ms: diam, getar, diam, getar, …) | Suara | Layar kunci | Kategori `notifications.category` |
|---|---|---|---|---|---|---|
| `panic_v1` | Darurat | MAX (5) | `0, 1000, 400, 1000, 400, 1000, 400, 2000` (diulang: FLAG_INSISTENT) | `res/raw/siren.wav`, `USAGE_ALARM` | publik | `panic` |
| `security_v1` | Tamu & keamanan | HIGH (4) | `0, 400, 200, 400, 200, 400` | bawaan | privat | `visitor`, `security` |
| `billing_v1` | Tagihan & pembayaran | HIGH (4) | `0, 300, 150, 300` | bawaan | privat | `billing`, `payment` |
| `general_v1` | Info & kegiatan | DEFAULT (3) | `0, 250, 150, 250` | bawaan | privat | lainnya (`announcement`, `event`, `report`, `loan`, `poll`, `system`) |

Importance HIGH menampilkan notifikasi mengambang (heads-up) + bunyi + getar; DEFAULT bunyi + getar tanpa mengambang. LOW/MIN tidak bergetar, jadi tidak dipakai.

## 3. Kode Flutter

Kode sebenarnya ada di `mobile/lib/core/notifications/` (bukan salinan di dokumen ini, agar tidak berbeda). Paket: `firebase_core`, `firebase_messaging` 17, `flutter_local_notifications` 23 (API bernama: `plugin.show(id:, title:, body:, notificationDetails:)`, `plugin.initialize(settings:)`).

| File | Isi |
|---|---|
| `channels.dart` | `SpChannels`: 4 kanal dari tabel §2, `ensureCreated`, `byId` (ID tak dikenal jatuh ke `general_v1`) |
| `push_service.dart` | `PushService`: init Firebase (gagal-aman bila `google-services.json` tidak ada), buat kanal, tampilkan push saat aplikasi terbuka di kanal yang sama, buka `data.link` yang lolos `safeAppPath`, anti-duplikat `notification_id`, izin notifikasi, `registerToken` / `unregisterToken` |
| `background_handler.dart` | handler isolat latar belakang: hanya menggambar pesan **data-only** (panic); pesan ber-`notification` digambar Android sendiri di kanalnya |
| `panic_alarm.dart` | `showPanicAlarm`: kanal `panic_v1`, `USAGE_ALARM`, `FLAG_INSISTENT` (suara dan getar berulang), `fullScreenIntent` hanya di HP akun security, `timeoutAfter` 120 detik; `cancelPanicAlarm`; ID notifikasi dari ID kejadian |
| `notification_links.dart` | `safeAppPath` (hanya path relatif ke rute dikenal, tolak skema, `//`, `..`, titik/garis miring ter-encode) dan `stableNotificationId` (FNV-1a, sama di semua isolat) |

Hal yang sengaja begitu:
- **ID notifikasi stabil.** Alarm digambar dari isolat latar belakang dan dibatalkan dari isolat UI; `String.hashCode` tidak dijamin sama di antara keduanya, jadi dipakai FNV-1a.
- **Peran security dicache** di `SharedPreferences` (`DeviceFlags`) saat masuk, karena handler latar belakang tidak punya sesi Supabase untuk membaca klaim.
- **Token masih lewat `getToken()`** walau `firebase_messaging` 17 menandainya usang demi pendaftaran lewat Firebase Installation ID. Pendaftaran FID mati secara bawaan dan, bila dinyalakan, mematikan API token; server kita (`send-push`, `device_tokens.token`) mengirim ke token FCM. Pindah ke FID adalah perubahan kontrak backend tersendiri, belum dijadwalkan.
- **Alarm berhenti** saat notifikasi disentuh (`autoCancel`), saat `cancelPanicAlarm(eventId)` dipanggil (ack/batal/selesai, diisi di TM3.02/TM3.04), atau setelah 120 detik.

Pendaftaran token (`register_device_token`) berjalan di `sessionEffectsProvider` (`mobile/lib/app/providers.dart`) setiap kali pengguna berganti sesi, dan `unregister_device_token` dipanggil sebelum keluar (`auth_repository.dart`).

### 3.4 Aksi "Izinkan / Tolak" tamu

Pesan `visitor.awaiting` (kanal `security_v1`) ditampilkan aplikasi saat foreground dengan `actions: [AndroidNotificationAction('allow', 'Izinkan'), AndroidNotificationAction('deny', 'Tolak')]`. Untuk pesan yang ditampilkan Android saat aplikasi tertutup, ketukan membuka `/tamu/{id}` dengan dua tombol besar. `onBackgroundNotificationAction` memanggil RPC `visitor_host_decide` dengan sesi tersimpan.

### 3.5 Uji getar dari aplikasi

Pengaturan → Notifikasi → "Uji getar" per kanal:

```dart
final res = await http.post(
  Uri.parse('${config.edgeBaseUrl}/v1/push/test'),
  headers: {
    'Authorization': 'Bearer ${supabase.auth.currentSession!.accessToken}',
    'Content-Type': 'application/json',
  },
  body: jsonEncode({'channel': 'billing'}),
);
// 200 → "Notifikasi uji dikirim. HP Anda seharusnya berbunyi dan bergetar."
// 409 push.no_device, 429 common.rate_limited → pesan l10n
```

## 4. Konfigurasi Android

Berkas sebenarnya: `mobile/android/app/src/main/AndroidManifest.xml` dan `mobile/android/app/build.gradle.kts`.

- Izin: `INTERNET`, `POST_NOTIFICATIONS`, `VIBRATE`, `USE_FULL_SCREEN_INTENT`.
- `meta-data` Firebase: kanal bawaan `general_v1` (pesan tanpa `channel_id` tetap bergetar), ikon status `ic_stat_satupagar`, warna `notification_accent`.
- `allowBackup=false`, `dataExtractionRules` mengecualikan semuanya, `usesCleartextTraffic=false`.
- Activity **tidak** memasang `showWhenLocked`/`turnScreenOn`: itu akan membuka seluruh aplikasi di HP terkunci. Hanya layar alarm yang boleh menyalakannya (§7).
- `res/raw/siren.wav` dibuat oleh `dart run tool/generate_siren.dart` (suara sementara buatan program, 2 detik); `res/raw/keep.xml` mencegah R8 membuangnya. Karena suara kanal dibekukan Android, **tetapkan suara final sebelum rilis pertama** atau siapkan `panic_v2`.
- Plugin Google Services hanya dipasang bila ada `google-services.json` (per flavor, tidak di-commit). Tanpa itu aplikasi tetap berjalan tanpa push.

## 5. Payload dari server

Lihat `04-data-dan-kontrak.md` §4. Ringkasnya: notifikasi biasa membawa `notification` + `android.notification.channel_id`; panic data-only dengan `android.priority = HIGH`, `ttl = 120s`. Tanpa `channel_id`, Android memakai `general_v1` (tetap bergetar, tetapi polanya tidak sesuai jenis) — karena itu TM1.05 wajib sebelum rilis.

## 6. Getar di dalam aplikasi

Lihat `03-design-system-mobile.md` §5 (`HapticFeedback` untuk tahan tombol panic, salin rekening, hasil scan).

## 7. Bagian native kecil (Kotlin) untuk security

Dikerjakan di TM3.02 lewat `MethodChannel('id.satupagar.app/alarm')`:

| Metode | Isi |
|---|---|
| `enterAlarmMode()` | `setShowWhenLocked(true)`, `setTurnScreenOn(true)` hanya saat layar alarm tampil (dipanggil saat aplikasi dibuka dari full-screen intent panic) |
| `exitAlarmMode()` | kembalikan keduanya ke `false` saat layar alarm ditutup |
| `canUseFullScreenIntent()` / `openFullScreenIntentSettings()` | Android 14+: `NotificationManager.canUseFullScreenIntent()`, intent `ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT` (alternatif: `requestFullScreenIntentPermission()` dari plugin) |
| `isDndAccessGranted()` / `openDndAccessSettings()` | `isNotificationPolicyAccessGranted`, intent `ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS` |
| `bypassDnd` untuk `panic_v1` | **Belum diputuskan.** `AndroidNotificationChannel` punya `bypassDnd`, tetapi sifat kanal dibekukan saat dibuat, dan efeknya bergantung pada akses Jangan Ganggu. Uji di perangkat (TM3.03) lalu putuskan sebelum rilis pertama; kanal yang sudah terlanjur dibuat tanpa `bypassDnd` butuh ID baru |
| `isIgnoringBatteryOptimizations()` / `openBatterySettings()` | `PowerManager.isIgnoringBatteryOptimizations`, intent ke pengaturan baterai |

## 8. Matriks uji perangkat (isi saat TM5.01)

Gunakan akun & kejadian sintetis di staging. Kirim lewat `POST /v1/push/test` (setiap kanal) dan lewat panic sungguhan di staging.

| Android / merek | Kondisi aplikasi | Mode HP | Kanal | Bunyi? | Getar sesuai pola? | Layar penuh? | Latensi (s) | Catatan |
|---|---|---|---|---|---|---|---|---|
| 10 (API 29) | tertutup, layar terkunci | normal | panic_v1 | | | | | |
| 13 (API 33) | izin notifikasi ditolak → diberikan | getar | billing_v1 | | | — | | |
| 14 (API 34) | FSI aktif / nonaktif | senyap | panic_v1 | | | | | |
| 15 (API 35) | setelah Force Stop → dibuka lagi | normal | security_v1 | | | — | | |
| Xiaomi / HyperOS | dibersihkan dari Recent, tanpa "Mulai otomatis" → dengan | normal | panic_v1 | | | | | |
| Oppo / Vivo / Realme | penghemat baterai aktif | normal | general_v1 | | | — | | |

Catat juga: duplikasi (kirim ulang ID kejadian yang sama), pemberhentian alarm saat ack dari HP lain, dan p95 latensi warga → HP security (target ≤ 5 s, NFR-03). Hasil ini menggantikan matriks Capacitor di `docs/spikes/T2.01-panic-alarm.md`.
