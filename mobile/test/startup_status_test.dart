import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/core/config/edge_client.dart';
import 'package:satupagar/features/startup/startup_status.dart';

EdgeAppConfig config({int min = 0, String? maintenance}) => EdgeAppConfig(
  minAndroidVersionCode: min,
  latestAndroidVersionCode: 20,
  latestAndroidVersionName: '2.0.0',
  playStoreUrl: 'https://play.example/app',
  maintenanceMessage: maintenance,
  notificationChannelsVersion: 1,
);

void main() {
  test('starts normally when the worker is unreachable', () {
    expect(
      StartupStatus.evaluate(config: null, installedVersionCode: 1),
      isA<StartupOk>(),
    );
  });

  test('requires an update below the minimum (ACM00.1)', () {
    final status = StartupStatus.evaluate(
      config: config(min: 12),
      installedVersionCode: 11,
    );
    expect(status, isA<UpdateRequired>());
    expect((status as UpdateRequired).playStoreUrl, 'https://play.example/app');
  });

  test('allows the minimum version and newer', () {
    expect(
      StartupStatus.evaluate(config: config(min: 12), installedVersionCode: 12),
      isA<StartupOk>(),
    );
    expect(
      StartupStatus.evaluate(config: config(min: 12), installedVersionCode: 30),
      isA<StartupOk>(),
    );
  });

  test('does not block when the installed version cannot be read', () {
    expect(
      StartupStatus.evaluate(config: config(min: 12), installedVersionCode: 0),
      isA<StartupOk>(),
    );
  });

  test('shows maintenance, but an update still wins', () {
    expect(
      StartupStatus.evaluate(
        config: config(maintenance: 'Sampai 23.30'),
        installedVersionCode: 5,
      ),
      isA<Maintenance>(),
    );
    expect(
      StartupStatus.evaluate(
        config: config(min: 9, maintenance: 'x'),
        installedVersionCode: 5,
      ),
      isA<UpdateRequired>(),
    );
  });
}
