import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/login_page.dart';
import '../features/billing/bills_page.dart';
import '../features/home/home_page.dart';
import '../features/home/more_page.dart';
import '../features/settings/notification_settings_page.dart';
import '../features/startup/startup_pages.dart';
import 'providers.dart';
import 'redirect.dart';
import 'resident_shell.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = ValueNotifier<int>(0);
  void bump(Object? previous, Object? next) => refresh.value++;
  ref.listen(authStateProvider, bump);
  ref.listen(startupProvider, bump);

  final router = GoRouter(
    initialLocation: Routes.loading,
    refreshListenable: refresh,
    redirect: (context, state) {
      final session = ref.read(supabaseProvider).auth.currentSession;
      return redirectFor(
        startup: ref.read(startupProvider).value,
        signedIn: session != null,
        estateInactive: ref.read(claimsProvider).estateInactive,
        location: state.matchedLocation,
      );
    },
    routes: [
      GoRoute(path: Routes.loading, builder: (_, _) => const LoadingPage()),
      GoRoute(path: Routes.signIn, builder: (_, _) => const LoginPage()),
      // Branch order must match the destinations in resident_shell.dart.
      StatefulShellRoute.indexedStack(
        builder: (_, _, navigationShell) => ResidentShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(
            routes: [GoRoute(path: Routes.home, builder: (_, _) => const HomePage())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: Routes.bills, builder: (_, _) => const BillsPage())],
          ),
          StatefulShellBranch(
            routes: [GoRoute(path: Routes.more, builder: (_, _) => const MorePage())],
          ),
        ],
      ),
      GoRoute(
        path: Routes.updateRequired,
        builder: (_, _) => const UpdateRequiredPage(),
      ),
      GoRoute(
        path: Routes.maintenance,
        builder: (_, _) => const MaintenancePage(),
      ),
      GoRoute(
        path: Routes.estateInactive,
        builder: (_, _) => const EstateInactivePage(),
      ),
      GoRoute(
        path: Routes.notificationSettings,
        builder: (_, _) => const NotificationSettingsPage(),
      ),
    ],
    // A push may name a screen that is not built yet; land on home instead of an error page.
    onException: (context, state, router) => router.go(Routes.home),
  );

  ref.read(pushServiceProvider).listenForLinks((path) => router.go(path));
  ref.onDispose(() {
    refresh.dispose();
    router.dispose();
  });
  return router;
});
