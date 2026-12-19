import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/painting.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import '../security/device_flags.dart';
import 'channels.dart';
import 'notification_links.dart';

/// `Notification.FLAG_INSISTENT`: repeat sound and vibration until the notification is dealt with.
const _flagInsistent = 4;

/// FCM TTL for panic messages is 120 s; the alarm stops repeating after the same time.
const _alarmTimeoutMs = 120000;

bool isPanicMessage(Map<String, dynamic> data) =>
    data['type'] == 'panic' || data['type'] == 'panic_test';

/// Notification ID for a panic event, derived from the event ID so the alarm can be cancelled
/// from any isolate when someone acknowledges it or the sender cancels.
int panicNotificationId(String? eventId) => stableNotificationId('panic:${eventId ?? 'test'}');

/// Draws the emergency alarm. Panic messages are data-only, so nothing is shown unless the app
/// does it: loud channel, `USAGE_ALARM` audio, insistent repeat, and a full-screen intent for
/// security and coordinator phones.
Future<void> showPanicAlarm(
  FlutterLocalNotificationsPlugin plugin,
  Map<String, dynamic> data,
) async {
  final channel = SpChannels.panic;
  final fullScreen = await DeviceFlags.isSecurityDevice();
  await plugin.show(
    id: panicNotificationId(data['event_id'] as String?),
    title: data['title'] as String? ?? 'DARURAT',
    body: data['body'] as String? ?? '',
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        channel.id,
        channel.name,
        channelDescription: channel.description,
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
        timeoutAfter: _alarmTimeoutMs,
        icon: 'ic_stat_satupagar',
        color: const Color(0xFFC62828),
      ),
    ),
    payload: jsonEncode(data),
  );
}

/// Stops the alarm for one event (acknowledged, cancelled, or resolved).
Future<void> cancelPanicAlarm(
  FlutterLocalNotificationsPlugin plugin,
  String? eventId,
) => plugin.cancel(id: panicNotificationId(eventId));
