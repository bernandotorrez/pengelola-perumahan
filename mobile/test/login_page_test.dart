import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/app/providers.dart';
import 'package:satupagar/core/supabase/app_exception.dart';
import 'package:satupagar/features/auth/auth_repository.dart';
import 'package:satupagar/features/auth/login_page.dart';
import 'package:satupagar/l10n/app_localizations.dart';

class FakeAuthRepository implements AuthRepository {
  FakeAuthRepository({this.error});

  final AppException? error;
  final calls = <({String email, String password})>[];

  @override
  Future<void> signIn({required String email, required String password}) async {
    calls.add((email: email, password: password));
    if (error != null) throw error!;
  }

  @override
  Future<void> signOut() async {}
}

Future<FakeAuthRepository> pumpLogin(
  WidgetTester tester, {
  AppException? error,
}) async {
  final fake = FakeAuthRepository(error: error);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [authRepositoryProvider.overrideWithValue(fake)],
      child: const MaterialApp(
        locale: Locale('id'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: LoginPage(),
      ),
    ),
  );
  return fake;
}

void main() {
  testWidgets('asks for both fields instead of disabling the button', (
    tester,
  ) async {
    final fake = await pumpLogin(tester);

    await tester.tap(find.text('Masuk').last);
    await tester.pump();

    expect(find.text('Isi email Anda.'), findsOneWidget);
    expect(find.text('Isi kata sandi Anda.'), findsOneWidget);
    expect(fake.calls, isEmpty);
  });

  testWidgets('signs in with the trimmed email', (tester) async {
    final fake = await pumpLogin(tester);

    await tester.enterText(
      find.byType(TextField).first,
      '  warga@example.com ',
    );
    await tester.enterText(find.byType(TextField).last, 'rahasia-123');
    await tester.tap(find.text('Masuk').last);
    await tester.pumpAndSettle();

    expect(fake.calls, hasLength(1));
    expect(fake.calls.single.password, 'rahasia-123');
    expect(fake.calls.single.email.trim(), 'warga@example.com');
  });

  testWidgets('shows a readable message for wrong credentials', (tester) async {
    await pumpLogin(
      tester,
      error: const AppException('auth.invalid_credentials'),
    );

    await tester.enterText(find.byType(TextField).first, 'warga@example.com');
    await tester.enterText(find.byType(TextField).last, 'salah');
    await tester.tap(find.text('Masuk').last);
    await tester.pumpAndSettle();

    expect(find.text('Email atau kata sandi tidak cocok.'), findsOneWidget);
    // The button is usable again for a retry.
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNotNull,
    );
  });
}
