import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/app/redirect.dart';
import 'package:satupagar/features/startup/startup_status.dart';

String? go({
  StartupStatus? startup = const StartupOk(),
  bool signedIn = false,
  bool estateInactive = false,
  required String to,
}) => redirectFor(
  startup: startup,
  signedIn: signedIn,
  estateInactive: estateInactive,
  location: to,
);

void main() {
  test('waits on the loading screen until start-up is decided', () {
    expect(go(startup: null, to: Routes.home), Routes.loading);
    expect(go(startup: null, to: Routes.loading), isNull);
  });

  test('a forced update beats everything, even when signed in', () {
    const update = UpdateRequired(playStoreUrl: 'https://play.example');
    expect(
      go(startup: update, signedIn: true, to: Routes.home),
      Routes.updateRequired,
    );
    expect(go(startup: update, to: Routes.signIn), Routes.updateRequired);
    expect(go(startup: update, to: Routes.updateRequired), isNull);
  });

  test('maintenance sends everyone to the maintenance screen', () {
    const maintenance = Maintenance(message: 'Sebentar');
    expect(
      go(startup: maintenance, signedIn: true, to: Routes.home),
      Routes.maintenance,
    );
    expect(go(startup: maintenance, to: Routes.maintenance), isNull);
  });

  test('leaves the gate screens once start-up is fine', () {
    expect(go(to: Routes.loading), Routes.signIn);
    expect(go(signedIn: true, to: Routes.loading), Routes.home);
    expect(go(to: Routes.updateRequired), Routes.signIn);
    expect(go(signedIn: true, to: Routes.maintenance), Routes.home);
  });

  test('signed-out users only see the sign-in screen', () {
    expect(go(to: Routes.home), Routes.signIn);
    expect(go(to: Routes.notificationSettings), Routes.signIn);
    expect(go(to: Routes.signIn), isNull);
  });

  test('signed-in users do not see the sign-in screen', () {
    expect(go(signedIn: true, to: Routes.signIn), Routes.home);
    expect(go(signedIn: true, to: Routes.home), isNull);
    expect(go(signedIn: true, to: Routes.notificationSettings), isNull);
  });

  test('an inactive estate locks signed-in users to its notice', () {
    expect(
      go(signedIn: true, estateInactive: true, to: Routes.home),
      Routes.estateInactive,
    );
    expect(
      go(signedIn: true, estateInactive: true, to: Routes.estateInactive),
      isNull,
    );
    expect(go(signedIn: true, to: Routes.estateInactive), Routes.home);
  });
}
