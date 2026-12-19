import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config/app_config.dart';
import '../core/notifications/push_service.dart';
import '../core/security/secure_local_storage.dart';
import 'app.dart';
import 'providers.dart';

/// Shared entry for both flavors: `main_staging.dart` and `main_prod.dart`.
Future<void> bootstrap(AppConfig config) async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('id_ID');

  if (!config.isConfigured) {
    runApp(const MissingConfigApp());
    return;
  }

  await Supabase.initialize(
    url: config.supabaseUrl,
    // The legacy anon key and the new publishable key are both accepted here.
    publishableKey: config.supabaseAnonKey,
    authOptions: FlutterAuthClientOptions(localStorage: SecureLocalStorage()),
  );
  await PushService.instance.init();

  runApp(
    ProviderScope(
      overrides: [appConfigProvider.overrideWithValue(config)],
      child: const SatuPagarApp(),
    ),
  );
}
