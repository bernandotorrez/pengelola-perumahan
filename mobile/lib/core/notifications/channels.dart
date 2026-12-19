import 'dart:typed_data';

import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Android notification channels, the contract shared with
/// `workers/edge/src/channels.ts` and `supabase/functions/_shared/fcm.ts`
/// (docs-mobile/09-push-notifikasi-dan-getar.md). `test/channels_contract_test.dart` fails when
/// the IDs or vibration patterns here drift from the Worker.
///
/// Android freezes a channel's sound and vibration when it is first created on a phone. To change
/// a pattern, add a new versioned ID (`billing_v2`), delete the old channel, and bump [version].
abstract final class SpChannels {
  static const version = 1;

  static final panic = AndroidNotificationChannel(
    'panic_v1',
    'Darurat',
    description: 'Alarm darurat dari warga. Berbunyi dan bergetar sampai disentuh.',
    importance: Importance.max,
    sound: const RawResourceAndroidNotificationSound('siren'),
    audioAttributesUsage: AudioAttributesUsage.alarm,
    vibrationPattern: Int64List.fromList([
      0,
      1000,
      400,
      1000,
      400,
      1000,
      400,
      2000,
    ]),
  );

  static final security = AndroidNotificationChannel(
    'security_v1',
    'Tamu & keamanan',
    description: 'Tamu menunggu izin, tamu masuk, dan info keamanan.',
    importance: Importance.high,
    vibrationPattern: Int64List.fromList([0, 400, 200, 400, 200, 400]),
  );

  static final billing = AndroidNotificationChannel(
    'billing_v1',
    'Tagihan & pembayaran',
    description: 'Tagihan terbit, jatuh tempo, dan status pembayaran.',
    importance: Importance.high,
    vibrationPattern: Int64List.fromList([0, 300, 150, 300]),
  );

  static final general = AndroidNotificationChannel(
    'general_v1',
    'Info & kegiatan',
    description: 'Pengumuman, kegiatan, laporan, dan voting.',
    vibrationPattern: Int64List.fromList([0, 250, 150, 250]),
  );

  static final all = <AndroidNotificationChannel>[
    panic,
    security,
    billing,
    general,
  ];

  /// Channel for an FCM `data.channel_id`; unknown or missing IDs fall back to [general].
  static AndroidNotificationChannel byId(String? id) =>
      all.firstWhere((channel) => channel.id == id, orElse: () => general);

  /// Short key used by `POST /v1/push/test`.
  static String keyOf(AndroidNotificationChannel channel) => channel.id.split('_').first;

  /// Creating an existing channel is a no-op, so this is safe on every start.
  static Future<void> ensureCreated(
    FlutterLocalNotificationsPlugin plugin,
  ) async {
    final android = plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    if (android == null) return;
    for (final channel in all) {
      await android.createNotificationChannel(channel);
    }
  }
}
