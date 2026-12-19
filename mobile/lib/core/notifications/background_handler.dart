import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'channels.dart';
import 'panic_alarm.dart';

/// Runs in its own isolate when a push arrives while the app is in the background or closed.
///
/// Messages that carry a `notification` block are drawn by Android itself, on the channel named
/// in `android.notification.channel_id`, which already gives the right sound and vibration. Only
/// data-only messages (the panic alarm) need drawing here.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  if (message.notification != null || !isPanicMessage(message.data)) return;
  await Firebase.initializeApp();
  final plugin = FlutterLocalNotificationsPlugin();
  await plugin.initialize(
    settings: const InitializationSettings(
      android: AndroidInitializationSettings('ic_stat_satupagar'),
    ),
  );
  await SpChannels.ensureCreated(plugin);
  await showPanicAlarm(plugin, message.data);
}
