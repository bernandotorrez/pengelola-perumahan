import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config/app_config.dart';
import '../core/config/edge_client.dart';
import '../core/notifications/push_service.dart';
import '../core/security/device_flags.dart';
import '../core/supabase/session_claims.dart';
import '../features/auth/auth_repository.dart';
import '../features/startup/startup_status.dart';

/// Overridden in `bootstrap` with the flavor's config.
final appConfigProvider = Provider<AppConfig>(
  (ref) => throw UnimplementedError('appConfigProvider'),
);

final supabaseProvider = Provider<SupabaseClient>(
  (ref) => Supabase.instance.client,
);

final pushServiceProvider = Provider<PushService>(
  (ref) => PushService.instance,
);

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => SupabaseAuthRepository(
    ref.watch(supabaseProvider),
    ref.watch(pushServiceProvider),
  ),
);

/// The signed-in user, refreshed on every auth change. Screens read this instead of the client.
final currentUserProvider = Provider<User?>((ref) {
  ref.watch(authStateProvider);
  return ref.watch(supabaseProvider).auth.currentUser;
});

final authStateProvider = StreamProvider<AuthState>(
  (ref) => ref.watch(supabaseProvider).auth.onAuthStateChange,
);

/// Null when the flavor has no `EDGE_BASE_URL`; the app then skips the version check.
final edgeClientProvider = Provider<EdgeClient?>((ref) {
  final config = ref.watch(appConfigProvider);
  if (!config.hasEdge) return null;
  final client = EdgeClient(baseUrl: config.edgeBaseUrl);
  ref.onDispose(client.close);
  return client;
});

final packageInfoProvider = FutureProvider<PackageInfo>(
  (ref) => PackageInfo.fromPlatform(),
);

/// Version and maintenance check before login. Fails open (see [StartupStatus.evaluate]).
final startupProvider = FutureProvider<StartupStatus>((ref) async {
  final edge = ref.watch(edgeClientProvider);
  EdgeAppConfig? config;
  if (edge != null) {
    try {
      config = await edge.getAppConfig();
    } on EdgeException catch (error) {
      debugPrint('app config unavailable, continuing: $error');
    }
  }
  final info = await ref.watch(packageInfoProvider.future);
  return StartupStatus.evaluate(
    config: config,
    installedVersionCode: int.tryParse(info.buildNumber) ?? 0,
  );
});

/// Claims of the current session, read fresh on every auth change.
final claimsProvider = Provider<SessionClaims>((ref) {
  ref.watch(authStateProvider);
  final session = ref.watch(supabaseProvider).auth.currentSession;
  return session == null ? SessionClaims.empty : SessionClaims.fromJwt(session.accessToken);
});

/// Security accounts work night shifts, so they start in dark mode (docs/03 section 2.2).
final themeModeProvider = Provider<ThemeMode>(
  (ref) => ref.watch(claimsProvider).isSecurity ? ThemeMode.dark : ThemeMode.system,
);

/// Side effects of a sign-in: remember if this phone belongs to a security account (the alarm
/// reads it while the app is closed) and register the push token. Watched once by the app.
final sessionEffectsProvider = Provider<void>((ref) {
  String? handledUser;
  ref.listen<AsyncValue<AuthState>>(authStateProvider, (_, next) async {
    final session = next.value?.session;
    if (session == null) {
      handledUser = null;
      return;
    }
    if (handledUser == session.user.id) return;
    handledUser = session.user.id;
    try {
      final claims = SessionClaims.fromJwt(session.accessToken);
      await DeviceFlags.setSecurityDevice(value: claims.isSecurity);
      final info = await ref.read(packageInfoProvider.future);
      await ref
          .read(pushServiceProvider)
          .registerToken(
            ref.read(supabaseProvider),
            appVersion: '${info.version}+${info.buildNumber}',
          );
    } on Object catch (error) {
      debugPrint('post sign-in setup failed: $error');
    }
  }, fireImmediately: true);
});
