import '../../core/config/edge_client.dart';

/// What the start-up check decided (docs-mobile/06 section 1).
sealed class StartupStatus {
  const StartupStatus();

  /// Pure decision so it can be tested: [config] is null when the worker could not be reached,
  /// and then the app starts normally (fail open: an edge outage must never lock people out).
  static StartupStatus evaluate({
    required EdgeAppConfig? config,
    required int installedVersionCode,
  }) {
    if (config == null) return const StartupOk();
    if (installedVersionCode > 0 && installedVersionCode < config.minAndroidVersionCode) {
      return UpdateRequired(playStoreUrl: config.playStoreUrl);
    }
    final message = config.maintenanceMessage;
    if (message != null) return Maintenance(message: message);
    return const StartupOk();
  }
}

class StartupOk extends StartupStatus {
  const StartupOk();
}

class UpdateRequired extends StartupStatus {
  const UpdateRequired({required this.playStoreUrl});
  final String playStoreUrl;
}

class Maintenance extends StartupStatus {
  const Maintenance({required this.message});
  final String message;
}
