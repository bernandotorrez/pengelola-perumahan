import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/core/supabase/app_exception.dart';
import 'package:satupagar/l10n/app_localizations_id.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

void main() {
  group('AppException.from', () {
    test('maps Postgres codes like the web does', () {
      expect(
        AppException.from(const PostgrestException(message: 'x', code: '42501')).messageKey,
        'errors.forbidden',
      );
      expect(
        AppException.from(const PostgrestException(message: 'x', code: '23505')).messageKey,
        'errors.duplicate',
      );
    });

    test('P0001 carries the l10n key as its message', () {
      expect(
        AppException.from(
          const PostgrestException(
            message: 'billing.already_pending',
            code: 'P0001',
          ),
        ).messageKey,
        'billing.already_pending',
      );
    });

    test('P0001 with free text never leaks to the user', () {
      expect(
        AppException.from(
          const PostgrestException(
            message: 'duplicate key value violates...',
            code: 'P0001',
          ),
        ).messageKey,
        'errors.unknown',
      );
    });

    test('maps bad credentials and rate limits', () {
      expect(
        AppException.from(
          const AuthException(
            'Invalid login credentials',
            statusCode: '400',
            code: 'invalid_credentials',
          ),
        ).messageKey,
        'auth.invalid_credentials',
      );
      expect(
        AppException.from(const AuthException('slow down', statusCode: '429')).messageKey,
        'common.rate_limited',
      );
    });

    test('maps network failures and unknown errors', () {
      expect(
        AppException.from(const SocketException('no route')).messageKey,
        'errors.network',
      );
      expect(
        AppException.from(StateError('boom')).messageKey,
        'errors.unknown',
      );
    });

    test('keeps an existing AppException', () {
      const original = AppException('errors.not_found');
      expect(AppException.from(original), same(original));
    });
  });

  group('messageForKey', () {
    final l10n = AppLocalizationsId();

    test('resolves known keys to Indonesian', () {
      expect(messageForKey(l10n, 'errors.forbidden'), l10n.errorsForbidden);
      expect(
        messageForKey(l10n, 'auth.invalid_credentials'),
        l10n.authInvalidCredentials,
      );
      expect(messageForKey(l10n, 'push.no_device'), l10n.notifTestNoDevice);
      expect(messageForKey(l10n, 'network'), l10n.errorsNetwork);
    });

    test('unknown keys fall back to the generic message', () {
      expect(messageForKey(l10n, 'billing.something_new'), l10n.errorsUnknown);
    });
  });
}
