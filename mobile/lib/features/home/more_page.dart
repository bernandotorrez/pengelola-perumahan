import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/redirect.dart';
import '../../l10n/app_localizations.dart';

/// Everything that has no tab of its own yet.
class MorePage extends ConsumerWidget {
  const MorePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(l10n.moreTitle)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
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
