import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/providers.dart';
import '../../l10n/app_localizations.dart';
import 'startup_status.dart';

/// Centered message screen shared by the start-up states.
class _MessageScaffold extends StatelessWidget {
  const _MessageScaffold({required this.title, this.body, this.action});

  final String title;
  final String? body;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(
                    header: true,
                    child: Text(title, style: theme.textTheme.headlineSmall),
                  ),
                  if (body != null) ...[
                    const SizedBox(height: 12),
                    Text(body!),
                  ],
                  if (action != null) ...[const SizedBox(height: 24), action!],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class LoadingPage extends StatelessWidget {
  const LoadingPage({super.key});

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: Center(
        child: Semantics(
          label: l10n.startupLoading,
          child: const CircularProgressIndicator(),
        ),
      ),
    );
  }
}

class UpdateRequiredPage extends ConsumerWidget {
  const UpdateRequiredPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final status = ref.watch(startupProvider).value;
    final url = status is UpdateRequired ? status.playStoreUrl : '';
    return _MessageScaffold(
      title: l10n.updateRequiredTitle,
      body: l10n.updateRequiredBody,
      action: url.isEmpty
          ? null
          : FilledButton(
              onPressed: () => launchUrl(
                Uri.parse(url),
                mode: LaunchMode.externalApplication,
              ),
              child: Text(l10n.updateRequiredAction),
            ),
    );
  }
}

class MaintenancePage extends ConsumerWidget {
  const MaintenancePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final status = ref.watch(startupProvider).value;
    return _MessageScaffold(
      title: l10n.maintenanceTitle,
      body: status is Maintenance ? status.message : null,
    );
  }
}

class EstateInactivePage extends ConsumerWidget {
  const EstateInactivePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    return _MessageScaffold(
      title: l10n.estateInactiveTitle,
      body: l10n.estateInactiveBody,
      action: OutlinedButton(
        onPressed: () => ref.read(authRepositoryProvider).signOut(),
        child: Text(l10n.authSignOut),
      ),
    );
  }
}
