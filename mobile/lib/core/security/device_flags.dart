import 'package:shared_preferences/shared_preferences.dart';

/// Flags the background isolate needs without a Supabase session. The panic alarm runs while the
/// app is closed, so it cannot read roles from the JWT; the role is cached here at sign-in.
/// Non-sensitive: it only decides whether the alarm is full screen.
abstract final class DeviceFlags {
  static const _securityKey = 'device.is_security';

  static Future<bool> isSecurityDevice() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_securityKey) ?? false;
  }

  static Future<void> setSecurityDevice({required bool value}) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_securityKey, value);
  }
}
