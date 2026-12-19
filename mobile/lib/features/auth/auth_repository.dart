import 'package:flutter/foundation.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/notifications/push_service.dart';
import '../../core/security/device_flags.dart';
import '../../core/supabase/app_exception.dart';

/// Sign-in and sign-out. An interface so screens can be tested without Supabase.
abstract interface class AuthRepository {
  /// Throws [AppException] with a message key the screen can show.
  Future<void> signIn({required String email, required String password});

  Future<void> signOut();
}

class SupabaseAuthRepository implements AuthRepository {
  SupabaseAuthRepository(this._client, this._push);

  final SupabaseClient _client;
  final PushService _push;

  @override
  Future<void> signIn({required String email, required String password}) async {
    try {
      await _client.auth.signInWithPassword(
        email: email.trim(),
        password: password,
      );
    } on Object catch (error) {
      throw AppException.from(error);
    }
  }

  @override
  Future<void> signOut() async {
    // Detach this phone first, so the old account stops getting its pushes here.
    try {
      await _push.unregisterToken(_client);
    } on Object catch (error) {
      debugPrint('unregister_device_token failed: $error');
    }
    await DeviceFlags.setSecurityDevice(value: false);
    await _client.auth.signOut();
  }
}
