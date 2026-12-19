import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../core/config/edge_client.dart';
import '../../core/notifications/channels.dart';
import '../../core/supabase/app_exception.dart';
import '../../l10n/app_localizations.dart';

final _permissionProvider = FutureProvider.autoDispose<bool>(
  (ref) => ref.watch(pushServiceProvider).permissionGranted(),
);

/// Permission status and the "test notification and vibration" buttons (BRM01.6, ACM01.3).
class NotificationSettingsPage extends ConsumerStatefulWidget {
  const NotificationSettingsPage({super.key});

  @override
  ConsumerState<NotificationSettingsPage> createState() => _NotificationSettingsPageState();
}

class _NotificationSettingsPageState extends ConsumerState<NotificationSettingsPage> {
  String? _sending;

  String _label(AppLocalizations l10n, String key) => switch (key) {
    'panic' => l10n.notifChannelPanic,
    'security' => l10n.notifChannelSecurity,
    'billing' => l10n.notifChannelBilling,
    _ => l10n.notifChannelGeneral,
  };

  Future<void> _sendTest(String channelKey) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final edge = ref.read(edgeClientProvider);
    final token = ref.read(supabaseProvider).auth.currentSession?.accessToken;
    if (edge == null || token == null) {
      messenger.showSnackBar(
        SnackBar(content: Text(l10n.notifTestNotConfigured)),
      );
      return;
    }
    setState(() => _sending = channelKey);
    String message;
    try {
      await edge.pushTest(channel: channelKey, accessToken: token);
      message = l10n.notifTestSent;
    } on EdgeException catch (error) {
      message = messageForKey(l10n, error.key);
    } finally {
      if (mounted) setState(() => _sending = null);
    }
    messenger.showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final push = ref.watch(pushServiceProvider);
    final permission = ref.watch(_permissionProvider);
    final granted = permission.value ?? false;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.notifSettingsTitle)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(l10n.notifPermissionTitle, style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            Text(granted ? l10n.notifPermissionOn : l10n.notifPermissionOff),
            if (!granted) ...[
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () async {
                  await push.requestPermission();
                  ref.invalidate(_permissionProvider);
                },
                child: Text(l10n.notifPermissionRequest),
              ),
            ],
            if (!push.available) ...[
              const SizedBox(height: 12),
              Text(
                l10n.notifPushUnavailable,
                style: TextStyle(color: theme.colorScheme.error),
              ),
            ],
            const SizedBox(height: 32),
            Text(l10n.notifTestTitle, style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            Text(l10n.notifTestBody),
            const SizedBox(height: 12),
            for (final channel in SpChannels.all) ...[
              OutlinedButton(
                onPressed: _sending == null ? () => _sendTest(SpChannels.keyOf(channel)) : null,
                child: Text(
                  _sending == SpChannels.keyOf(channel)
                      ? l10n.notifTestSending
                      : _label(l10n, SpChannels.keyOf(channel)),
                ),
              ),
              const SizedBox(height: 8),
            ],
          ],
        ),
      ),
    );
  }
}
