import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

/// Error answered by `satupagar-edge` (`{"error": "<key>"}`, docs-mobile/07 section 3).
class EdgeException implements Exception {
  const EdgeException(this.key, {this.statusCode});

  /// Server error key such as `push.no_device`; `network` when no answer arrived.
  final String key;
  final int? statusCode;

  @override
  String toString() => 'EdgeException($key, $statusCode)';
}

/// `GET /v1/app/config`: version gates and maintenance, readable before login.
class EdgeAppConfig {
  const EdgeAppConfig({
    required this.minAndroidVersionCode,
    required this.latestAndroidVersionCode,
    required this.latestAndroidVersionName,
    required this.playStoreUrl,
    required this.maintenanceMessage,
    required this.notificationChannelsVersion,
  });

  factory EdgeAppConfig.fromJson(Map<String, dynamic> json) {
    final maintenance = json['maintenance'];
    return EdgeAppConfig(
      minAndroidVersionCode: _int(json['min_android_version_code']),
      latestAndroidVersionCode: _int(json['latest_android_version_code']),
      latestAndroidVersionName: json['latest_android_version_name'] as String? ?? '',
      playStoreUrl: json['play_store_url'] as String? ?? '',
      maintenanceMessage: maintenance is Map<String, dynamic>
          ? (maintenance['message'] as String? ?? '')
          : null,
      notificationChannelsVersion: _int(json['notification_channels_version']),
    );
  }

  final int minAndroidVersionCode;
  final int latestAndroidVersionCode;
  final String latestAndroidVersionName;
  final String playStoreUrl;

  /// Null when there is no maintenance window.
  final String? maintenanceMessage;
  final int notificationChannelsVersion;

  static int _int(Object? value) => value is int ? value : 0;
}

/// Result of `POST /v1/push/test`.
class PushTestResult {
  const PushTestResult({
    required this.channel,
    required this.sent,
    required this.failed,
    required this.removed,
  });

  factory PushTestResult.fromJson(Map<String, dynamic> json) => PushTestResult(
    channel: json['channel'] as String? ?? '',
    sent: json['sent'] as int? ?? 0,
    failed: json['failed'] as int? ?? 0,
    removed: json['removed'] as int? ?? 0,
  );

  final String channel;
  final int sent;
  final int failed;
  final int removed;
}

/// Thin client for the Cloudflare Worker in `workers/edge`.
class EdgeClient {
  EdgeClient({required this.baseUrl, http.Client? client}) : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;

  /// The app must start even when the worker is down, so callers treat failure as "fine".
  static const configTimeout = Duration(seconds: 3);

  Uri _uri(String path) => Uri.parse('${baseUrl.replaceAll(RegExp(r'/+$'), '')}$path');

  Future<EdgeAppConfig> getAppConfig() async {
    final json = await _send(
      () => _client.get(_uri('/v1/app/config')).timeout(configTimeout),
    );
    return EdgeAppConfig.fromJson(json);
  }

  /// [channel] is one of `panic`, `security`, `billing`, `general`.
  Future<PushTestResult> pushTest({
    required String channel,
    required String accessToken,
  }) async {
    final json = await _send(
      () => _client
          .post(
            _uri('/v1/push/test'),
            headers: {
              'Authorization': 'Bearer $accessToken',
              'Content-Type': 'application/json',
            },
            body: jsonEncode({'channel': channel}),
          )
          .timeout(const Duration(seconds: 15)),
    );
    return PushTestResult.fromJson(json);
  }

  Future<Map<String, dynamic>> _send(
    Future<http.Response> Function() request,
  ) async {
    final http.Response response;
    try {
      response = await request();
    } on TimeoutException {
      throw const EdgeException('network');
    } on http.ClientException {
      throw const EdgeException('network');
    }
    Map<String, dynamic>? body;
    try {
      final decoded = jsonDecode(utf8.decode(response.bodyBytes));
      if (decoded is Map<String, dynamic>) body = decoded;
    } on FormatException {
      body = null;
    }
    if (response.statusCode >= 200 && response.statusCode < 300 && body != null) return body;
    throw EdgeException(
      body?['error'] as String? ?? 'common.upstream',
      statusCode: response.statusCode,
    );
  }

  void close() => _client.close();
}
