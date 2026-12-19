import 'dart:io';

import 'package:supabase_flutter/supabase_flutter.dart';

import '../../l10n/app_localizations.dart';

/// Typed failure carrying an l10n key, so screens never show raw server text.
/// Mapping mirrors the web (docs/02-arsitektur.md section 6.3).
class AppException implements Exception {
  const AppException(this.messageKey);

  /// `errors.forbidden`, `billing.already_pending`, ...
  final String messageKey;

  factory AppException.from(Object error) {
    if (error is AppException) return error;
    if (error is AuthException) {
      final status = int.tryParse(error.statusCode ?? '');
      if (status == 400 || status == 401 || error.code == 'invalid_credentials') {
        return const AppException('auth.invalid_credentials');
      }
      if (status == 429) return const AppException('common.rate_limited');
      return const AppException('errors.unknown');
    }
    if (error is PostgrestException) {
      switch (error.code) {
        case '42501':
          return const AppException('errors.forbidden');
        case '23505':
          return const AppException('errors.duplicate');
        // RPCs raise `P0001` with the l10n key as the message (docs/07 section 1).
        case 'P0001':
          final key = error.message.trim();
          return AppException(
            RegExp(r'^[a-z_]+\.[a-z0-9_.]+$').hasMatch(key) ? key : 'errors.unknown',
          );
      }
      return const AppException('errors.unknown');
    }
    if (error is SocketException || error is HttpException) {
      return const AppException('errors.network');
    }
    return const AppException('errors.unknown');
  }

  @override
  String toString() => 'AppException($messageKey)';
}

/// Resolves a message key (from [AppException] or the edge worker) to Indonesian text.
/// Unknown keys fall back to the generic message instead of leaking a code to the user.
String messageForKey(AppLocalizations l10n, String key) {
  return switch (key) {
    'errors.forbidden' => l10n.errorsForbidden,
    'errors.duplicate' => l10n.errorsDuplicate,
    'errors.network' || 'network' => l10n.errorsNetwork,
    'errors.not_found' || 'common.not_found' => l10n.errorsNotFound,
    'common.rate_limited' => l10n.errorsRateLimited,
    'auth.invalid_credentials' => l10n.authInvalidCredentials,
    'auth.unauthorized' => l10n.authUnauthorized,
    'push.no_device' => l10n.notifTestNoDevice,
    'push.not_configured' || 'common.not_configured' => l10n.notifTestNotConfigured,
    'push.provider_error' || 'common.upstream' => l10n.notifTestProviderError,
    _ => l10n.errorsUnknown,
  };
}
