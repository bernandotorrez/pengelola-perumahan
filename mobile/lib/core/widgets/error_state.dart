import 'package:flutter/material.dart';

import '../../l10n/app_localizations.dart';

/// A failed load with a way out. [message] is already user-facing text.
class ErrorState extends StatelessWidget {
  const ErrorState({required this.message, required this.onRetry, super.key});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          // liveRegion: TalkBack announces the failure when it replaces the content.
          Semantics(liveRegion: true, child: Text(message, textAlign: TextAlign.center)),
          const SizedBox(height: 16),
          OutlinedButton(onPressed: onRetry, child: Text(l10n.commonRetry)),
        ],
      ),
    );
  }
}
