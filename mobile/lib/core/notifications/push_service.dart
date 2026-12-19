import 'dart:collection';
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'background_handler.dart';
import 'channels.dart';
import 'notification_links.dart';
import 'panic_alarm.dart';

/// Push notifications for Android (docs-mobile/09-push-notifikasi-dan-getar.md).
///
/// Firebase needs a per-flavor `google-services.json` that is not in the repo. Without it
/// [available] stays false and everything else keeps working; the settings screen says so.
class PushService {
  PushService();

  /// Shared instance. Tests build their own.
  static final instance = PushService();

  final plugin = FlutterLocalNotificationsPlugin();

  /// True once Firebase initialised, that is, a `google-services.json` was present at build time.
  bool available = false;

  void Function(String path)? _onOpenLink;
  String? _pendingLink;
  final _shown = Queue<String>();
  static const _shownLimit = 200;

  /// Called once at start-up, before `runApp`.
  Future<void> init() async {
    try {
      await Firebase.initializeApp();
      available = true;
    } on Object catch (error) {
      available = false;
      debugPrint('Firebase not configured, push disabled: $error');
    }

    await plugin.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('ic_stat_satupagar'),
      ),
      onDidReceiveNotificationResponse: _onResponse,
    );
    await SpChannels.ensureCreated(plugin);
    if (!available) return;

    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);
    FirebaseMessaging.onMessage.listen(_onForegroundMessage);
    FirebaseMessaging.onMessageOpenedApp.listen(
      (message) => _open(message.data['link'] as String?),
    );
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    if (initial != null) _open(initial.data['link'] as String?);
  }

  /// The router registers here. A link that arrived before the router existed is delivered now.
  void listenForLinks(void Function(String path) onOpenLink) {
    _onOpenLink = onOpenLink;
    final pending = _pendingLink;
    if (pending != null) {
      _pendingLink = null;
      onOpenLink(pending);
    }
  }

  void _open(String? link) {
    final path = safeAppPath(link);
    if (path == null) return;
    final handler = _onOpenLink;
    if (handler == null) {
      _pendingLink = path;
    } else {
      handler(path);
    }
  }

  void _onResponse(NotificationResponse response) {
    final payload = response.payload;
    if (payload == null) return;
    try {
      final decoded = jsonDecode(payload);
      if (decoded is Map<String, dynamic>) _open(decoded['link'] as String?);
    } on FormatException {
      // A payload we did not write; ignore it.
    }
  }

  /// FCM does not draw notification messages while the app is open, so draw them on the same
  /// channel to keep the sound and vibration identical to the background case.
  Future<void> _onForegroundMessage(RemoteMessage message) async {
    final data = message.data;
    final id = data['notification_id'] as String?;
    if (id != null && !_remember(id)) return;

    if (isPanicMessage(data)) {
      await showPanicAlarm(plugin, data);
      return;
    }
    final notification = message.notification;
    if (notification == null) return;
    final channel = SpChannels.byId(data['channel_id'] as String?);
    await plugin.show(
      id: stableNotificationId(
        id ?? message.messageId ?? notification.title ?? 'push',
      ),
      title: notification.title,
      body: notification.body,
      notificationDetails: NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          channel.name,
          channelDescription: channel.description,
          importance: channel.importance,
          priority: Priority.high,
          vibrationPattern: channel.vibrationPattern,
          icon: 'ic_stat_satupagar',
        ),
      ),
      payload: jsonEncode(data),
    );
  }

  /// Returns false when [id] was already shown (FCM can redeliver).
  bool _remember(String id) {
    if (_shown.contains(id)) return false;
    _shown.addLast(id);
    if (_shown.length > _shownLimit) _shown.removeFirst();
    return true;
  }

  /// Whether the user allowed notifications for this app (Android 13+ runtime permission).
  Future<bool> permissionGranted() async {
    final android = plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    return await android?.areNotificationsEnabled() ?? false;
  }

  /// Ask only after a screen that explains why; never on first launch (BRM01.2).
  Future<bool> requestPermission() async {
    final android = plugin
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
    return await android?.requestNotificationsPermission() ?? false;
  }

  /// Registers this phone for push and keeps the token fresh. Call after sign-in.
  Future<void> registerToken(
    SupabaseClient supabase, {
    required String appVersion,
  }) async {
    if (!available) return;
    Future<void> register(String token) => supabase.rpc<void>(
      'register_device_token',
      params: {
        'p_token': token,
        'p_platform': 'android',
        'p_app_version': appVersion,
      },
    );
    // firebase_messaging 17 deprecates getToken in favour of registration by Firebase
    // Installation ID, which is off by default. The server sends to FCM registration tokens
    // (docs/07 send-push, device_tokens.token), so the token API stays until the backend moves.
    // ignore: deprecated_member_use
    final token = await FirebaseMessaging.instance.getToken();
    if (token != null) await register(token);
    // ignore: deprecated_member_use
    FirebaseMessaging.instance.onTokenRefresh.listen(register);
  }

  /// Removes this phone from the account. Call before signing out.
  Future<void> unregisterToken(SupabaseClient supabase) async {
    if (!available) return;
    // ignore: deprecated_member_use
    final token = await FirebaseMessaging.instance.getToken();
    if (token == null) return;
    await supabase.rpc<void>(
      'unregister_device_token',
      params: {'p_token': token},
    );
  }
}
