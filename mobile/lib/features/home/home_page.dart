import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/redirect.dart';
import '../../l10n/app_localizations.dart';

/// Placeholder home. The real resident and security homes arrive with TM2.02 and TM3.01.
class HomePage extends ConsumerWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(supabaseProvider).auth.currentUser;
    final metadata = user?.userMetadata;
    final name = (metadata?['full_name'] as String?) ?? user?.email ?? '';
    return Scaffold(
      appBar: AppBar(title: Text(l10n.homeTitle)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              l10n.homeGreeting(name),
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            const SizedBox(height: 24),
            Card(
              child: ListTile(
                minVerticalPadding: 12,
                title: Text(l10n.homeNotificationSettings),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push(Routes.notificationSettings),
              ),
            ),
            const SizedBox(height: 16),
            OutlinedButton(
              onPressed: () => ref.read(authRepositoryProvider).signOut(),
              child: Text(l10n.authSignOut),
            ),
          ],
        ),
      ),
    );
  }
}
