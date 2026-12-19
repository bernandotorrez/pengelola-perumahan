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
| `panic_v1` | Darurat | MAX (5) | `0, 1000, 400, 1000, 400, 1000, 400, 2000` (diulang: FLAG_INSISTENT) | `res/raw/siren.ogg`, `USAGE_ALARM` | publik | `panic` |
| `security_v1` | Tamu & keamanan | HIGH (4) | `0, 400, 200, 400, 200, 400` | bawaan | privat | `visitor`, `security` |
| `billing_v1` | Tagihan & pembayaran | HIGH (4) | `0, 300, 150, 300` | bawaan | privat | `billing`, `payment` |
| `general_v1` | Info & kegiatan | DEFAULT (3) | `0, 250, 150, 250` | bawaan | privat | lainnya (`announcement`, `event`, `report`, `loan`, `poll`, `system`) |

Importance HIGH menampilkan notifikasi mengambang (heads-up) + bunyi + getar; DEFAULT bunyi + getar tanpa mengambang. LOW/MIN tidak bergetar, jadi tidak dipakai.

## 3. Kode Flutter

> Paket: `firebase_core`, `firebase_messaging`, `flutter_local_notifications`. Nama parameter mengikuti versi paket per Desember 2026; cek changelog paket saat TM1.02 bila ada perubahan API.

### 3.1 `lib/core/notifications/channels.dart`

```dart
import 'dart:typed_data';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Contract shared with workers/edge/src/channels.ts and supabase/functions/_shared/fcm.ts.
/// Android freezes sound and vibration once a channel exists: change a pattern by adding a new
/// versioned ID, never by editing one.
class SpChannels {
  static const version = 1;

  static final panic = AndroidNotificationChannel(
    'panic_v1',
    'Darurat',
    description: 'Alarm darurat dari warga. Berbunyi dan bergetar sampai disentuh.',
    importance: Importance.max,
    playSound: true,
    sound: const RawResourceAndroidNotificationSound('siren'),
    audioAttributesUsage: AudioAttributesUsage.alarm,
    enableVibration: true,
    vibrationPattern: Int64List.fromList([0, 1000, 400, 1000, 400, 1000, 400, 2000]),
  );

  static final security = AndroidNotificationChannel(
    'security_v1',
    'Tamu & keamanan',
    description: 'Tamu menunggu izin, tamu masuk, info keamanan.',
    importance: Importance.high,
    enableVibration: true,
    vibrationPattern: Int64List.fromList([0, 400, 200, 400, 200, 400]),
  );

  static final billing = AndroidNotificationChannel(
    'billing_v1',
    'Tagihan & pembayaran',
    description: 'Tagihan terbit, jatuh tempo, status pembayaran.',
    importance: Importance.high,
    enableVibration: true,
    vibrationPattern: Int64List.fromList([0, 300, 150, 300]),
  );

  static final general = AndroidNotificationChannel(
    'general_v1',
    'Info & kegiatan',
    description: 'Pengumuman, kegiatan, laporan, voting.',
    importance: Importance.defaultImportance,
    enableVibration: true,
    vibrationPattern: Int64List.fromList([0, 250, 150, 250]),
  );

  static final all = [panic, security, billing, general];

  static AndroidNotificationChannel byId(String? id) =>
      all.firstWhere((c) => c.id == id, orElse: () => general);

  static Future<void> ensureCreated(FlutterLocalNotificationsPlugin plugin) async {
    final android = plugin.resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin>();
    if (android == null) return;
    for (final channel in all) {
      await android.createNotificationChannel(channel); // no-op if it already exists
    }
  }
}
```

### 3.2 Inisialisasi & izin (`push_service.dart`, ringkas)

```dart
final notifications = FlutterLocalNotificationsPlugin();

Future<void> initPush() async {
  await Firebase.initializeApp();
  FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

  await notifications.initialize(
    const InitializationSettings(
      android: AndroidInitializationSettings('ic_stat_satupagar'),
    ),
    onDidReceiveNotificationResponse: onNotificationTap,
    onDidReceiveBackgroundNotificationResponse: onBackgroundNotificationAction,
  );
  await SpChannels.ensureCreated(notifications);

  // Foreground: FCM does not draw notification messages while the app is open,
  // so draw it on the same channel to keep sound and vibration.
  FirebaseMessaging.onMessage.listen((message) async {
    if (isPanic(message.data)) return showPanicAlarm(notifications, message.data);
    final n = message.notification;
    if (n == null) return;
    final channel = SpChannels.byId(message.data['channel_id']);
    await notifications.show(
      notificationIdFor(message.data),
      n.title,
      n.body,
      NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          channel.name,
          importance: channel.importance,
          priority: Priority.high,
          vibrationPattern: channel.vibrationPattern,
          icon: 'ic_stat_satupagar',
        ),
      ),
      payload: jsonEncode(message.data),
    );
  });

  FirebaseMessaging.onMessageOpenedApp.listen((m) => openLink(m.data));
  final initial = await FirebaseMessaging.instance.getInitialMessage();
  if (initial != null) openLink(initial.data);
}

/// Called after an explanation screen, never on first launch.
Future<bool> requestNotificationPermission() async {
  final android = notifications.resolvePlatformSpecificImplementation<
      AndroidFlutterLocalNotificationsPlugin>();
  return await android?.requestNotificationsPermission() ?? false;
}

Future<void> registerToken(SupabaseClient supabase, String appVersion) async {
  final token = await FirebaseMessaging.instance.getToken();
  if (token != null) {
    await supabase.rpc('register_device_token', params: {
      'p_token': token,
      'p_platform': 'android',
      'p_app_version': appVersion,
    });
  }
  FirebaseMessaging.instance.onTokenRefresh.listen((t) => supabase.rpc(
        'register_device_token',
        params: {'p_token': t, 'p_platform': 'android', 'p_app_version': appVersion},
      ));
}
```

`openLink` hanya menerima path relatif yang cocok dengan rute aplikasi (`05-security-mobile.md` TM5).

### 3.3 Background handler & alarm panic

```dart
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  // Notification messages are already shown by Android on their channel;
  // only data-only messages (panic) need drawing here.
  if (message.notification != null || !isPanic(message.data)) return;
  await Firebase.initializeApp();
  final plugin = FlutterLocalNotificationsPlugin();
  await plugin.initialize(const InitializationSettings(
    android: AndroidInitializationSettings('ic_stat_satupagar'),
  ));
  await SpChannels.ensureCreated(plugin);
  await showPanicAlarm(plugin, message.data);
}

bool isPanic(Map<String, dynamic> data) =>
    data['type'] == 'panic' || data['type'] == 'panic_test';

const _flagInsistent = 4; // Notification.FLAG_INSISTENT: repeat sound/vibration until touched

Future<void> showPanicAlarm(
  FlutterLocalNotificationsPlugin plugin,
  Map<String, dynamic> data,
) async {
  final channel = SpChannels.panic;
  // Full screen only for security/koordinator accounts (BR07.9); everyone else gets a
  // heads-up alarm with the same sound and vibration. The role is cached at login.
  final fullScreen = await isSecurityDevice();
  await plugin.show(
    panicNotificationId(data['event_id'] as String?), // stable per event, so cancel/ack can clear it
    data['title'] as String? ?? 'DARURAT',
    data['body'] as String? ?? '',
    NotificationDetails(
      android: AndroidNotificationDetails(
        channel.id,
        channel.name,
        importance: Importance.max,
        priority: Priority.max,
        category: AndroidNotificationCategory.alarm,
        fullScreenIntent: fullScreen,
        visibility: NotificationVisibility.public,
        sound: channel.sound,
        audioAttributesUsage: AudioAttributesUsage.alarm,
        vibrationPattern: channel.vibrationPattern,
        additionalFlags: Int32List.fromList([_flagInsistent]),
        ongoing: true,
        autoCancel: true,
        timeoutAfter: 120000, // matches the 120 s FCM TTL
        icon: 'ic_stat_satupagar',
        color: const Color(0xFFC62828),
      ),
    ),
    payload: jsonEncode(data),
  );
}
```

Alarm berhenti saat: notifikasi disentuh (`autoCancel`), petugas menekan "Saya menuju lokasi" (aplikasi memanggil `plugin.cancel(panicNotificationId(eventId))`), atau event Realtime menunjukkan status bukan `active` lagi.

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

## 4. `AndroidManifest.xml` (bagian penting)

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.VIBRATE" />
<uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />

<application android:allowBackup="false" android:dataExtractionRules="@xml/data_extraction_rules" ...>
  <!-- Messages without a channel_id fall back to this channel (still vibrates). -->
  <meta-data
      android:name="com.google.firebase.messaging.default_notification_channel_id"
      android:value="general_v1" />
  <meta-data
      android:name="com.google.firebase.messaging.default_notification_icon"
      android:resource="@drawable/ic_stat_satupagar" />
  <meta-data
      android:name="com.google.firebase.messaging.default_notification_color"
      android:resource="@color/notification_accent" />

  <receiver
      android:exported="false"
      android:name="com.dexterous.flutterlocalnotifications.ActionBroadcastReceiver" />

  <!-- Do NOT set showWhenLocked/turnScreenOn here: that would expose the whole app on a
       locked phone. MainActivity turns them on only while the alarm screen is shown (§7). -->
  <activity android:name=".MainActivity" ... />
</application>
```

`res/raw/keep.xml` agar R8 tidak membuang suara alarm:

```xml
<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@raw/siren" />
```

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
| `setPanicBypassDnd()` | bila akses DND diberikan: `channel.setBypassDnd(true)` untuk `panic_v1` lalu `createNotificationChannel` ulang (satu-satunya pengaturan kanal yang boleh diubah aplikasi setelah dibuat dengan izin ini) |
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
