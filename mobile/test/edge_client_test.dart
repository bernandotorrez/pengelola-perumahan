import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:satupagar/core/config/edge_client.dart';

EdgeClient clientFor(Future<http.Response> Function(http.Request) handler) =>
    EdgeClient(baseUrl: 'https://edge.test/', client: MockClient(handler));

http.Response jsonResponse(int status, Object body) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

void main() {
  test('reads the app config', () async {
    final client = clientFor((request) async {
      expect(request.url.toString(), 'https://edge.test/v1/app/config');
      return jsonResponse(200, {
        'min_android_version_code': 12,
        'latest_android_version_code': 15,
        'latest_android_version_name': '1.3.0',
        'play_store_url': 'https://play.example',
        'maintenance': {'message': 'Pemeliharaan'},
        'notification_channels_version': 1,
      });
    });
    final config = await client.getAppConfig();
    expect(config.minAndroidVersionCode, 12);
    expect(config.latestAndroidVersionName, '1.3.0');
    expect(config.maintenanceMessage, 'Pemeliharaan');
  });

  test('maintenance null means no maintenance', () async {
    final client = clientFor(
      (_) async => jsonResponse(200, {'maintenance': null}),
    );
    expect((await client.getAppConfig()).maintenanceMessage, isNull);
  });

  test('sends the push test with the bearer token', () async {
    final client = clientFor((request) async {
      expect(request.method, 'POST');
      expect(request.url.path, '/v1/push/test');
      expect(request.headers['Authorization'], 'Bearer jwt-123');
      expect(jsonDecode(request.body), {'channel': 'billing'});
      return jsonResponse(200, {
        'channel': 'billing_v1',
        'sent': 2,
        'failed': 0,
        'removed': 0,
      });
    });
    final result = await client.pushTest(
      channel: 'billing',
      accessToken: 'jwt-123',
    );
    expect(result.channel, 'billing_v1');
    expect(result.sent, 2);
  });

  test('turns server errors into their key', () async {
    final client = clientFor(
      (_) async => jsonResponse(409, {'error': 'push.no_device'}),
    );
    await expectLater(
      client.pushTest(channel: 'general', accessToken: 't'),
      throwsA(
        isA<EdgeException>()
            .having((e) => e.key, 'key', 'push.no_device')
            .having((e) => e.statusCode, 'status', 409),
      ),
    );
  });

  test('a non-JSON error body still yields an exception', () async {
    final client = clientFor(
      (_) async => http.Response('<html>bad gateway</html>', 502),
    );
    await expectLater(
      client.getAppConfig(),
      throwsA(
        isA<EdgeException>().having((e) => e.key, 'key', 'common.upstream'),
      ),
    );
  });

  test('network failures become the network key', () async {
    final client = clientFor(
      (_) async => throw http.ClientException('offline'),
    );
    await expectLater(
      client.getAppConfig(),
      throwsA(isA<EdgeException>().having((e) => e.key, 'key', 'network')),
    );
  });
}
