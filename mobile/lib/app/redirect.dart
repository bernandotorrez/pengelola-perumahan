import '../features/startup/startup_status.dart';

/// Route names, shared by the router and the redirect rules.
abstract final class Routes {
  static const loading = '/memuat';
  static const signIn = '/masuk';
  static const home = '/';
  static const bills = '/tagihan';
  static const more = '/lainnya';
  static const updateRequired = '/perbarui';
  static const maintenance = '/pemeliharaan';
  static const estateInactive = '/perumahan-nonaktif';
  static const notificationSettings = '/akun/notifikasi';
}

/// Decides where a navigation must go, or null to let it through.
/// Pure on purpose, so every case is unit tested without a widget tree.
///
/// Order matters: a forced update or maintenance beats everything, then sign-in, then an
/// inactive estate (docs/README D42). MFA for management roles is the next rule to add (TM0.09).
String? redirectFor({
  required StartupStatus? startup,
  required bool signedIn,
  required bool estateInactive,
  required String location,
}) {
  if (startup == null) return location == Routes.loading ? null : Routes.loading;

  if (startup is UpdateRequired) {
    return location == Routes.updateRequired ? null : Routes.updateRequired;
  }
  if (startup is Maintenance) {
    return location == Routes.maintenance ? null : Routes.maintenance;
  }
  if (location == Routes.loading ||
      location == Routes.updateRequired ||
      location == Routes.maintenance) {
    return signedIn ? Routes.home : Routes.signIn;
  }

  if (!signedIn) return location == Routes.signIn ? null : Routes.signIn;
  if (location == Routes.signIn) return Routes.home;

  if (estateInactive) return location == Routes.estateInactive ? null : Routes.estateInactive;
  if (location == Routes.estateInactive) return Routes.home;
  return null;
}
