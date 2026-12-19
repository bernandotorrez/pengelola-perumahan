import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:satupagar/app/providers.dart';
import 'package:satupagar/app/theme/app_theme.dart';
import 'package:satupagar/core/supabase/app_exception.dart';
import 'package:satupagar/features/billing/bill.dart';
import 'package:satupagar/features/billing/billing_providers.dart';
import 'package:satupagar/features/billing/billing_repository.dart';
import 'package:satupagar/features/billing/bills_page.dart';
import 'package:satupagar/features/home/home_page.dart';
import 'package:satupagar/l10n/app_localizations.dart';

Bill bill(
  String id, {
  String period = '2026-12-01',
  String status = 'unpaid',
  int amount = 150000,
  int paid = 0,
  bool advance = false,
}) => Bill.fromJson({
  'id': id,
  'unit_id': 'u1',
  'bill_type': 'ipl',
  'period': period,
  'amount': amount,
  'paid_amount': paid,
  'due_date': '2026-12-10',
  'status': status,
  'is_advance': advance,
});

class FakeBillingRepository implements BillingRepository {
  FakeBillingRepository({
    this.units = const [BillingUnit(id: 'u1', label: 'C-12')],
    this.balance = const UnitBalance(
      unpaidCount: 1,
      unpaidTotal: 150000,
      pendingTotal: 0,
      waiverPendingTotal: 0,
      creditBalance: 0,
      remainingTotal: 150000,
    ),
    this.pages = const [],
    this.failBills = false,
  });

  final List<BillingUnit> units;
  final UnitBalance balance;
  final List<BillsBatch> pages;
  bool failBills;
  final requestedOffsets = <int>[];

  @override
  Future<List<BillingUnit>> listUnits() async => units;

  @override
  Future<UnitBalance> getBalance(String unitId) async => balance;

  @override
  Future<BillsBatch> listBills(String unitId, {int offset = 0, int limit = 20}) async {
    requestedOffsets.add(offset);
    if (failBills) throw const AppException('errors.network');
    final index = requestedOffsets.length - 1;
    return index < pages.length ? pages[index] : const BillsBatch(bills: [], hasMore: false);
  }
}

Future<void> pump(WidgetTester tester, FakeBillingRepository repo, Widget page) async {
  // A tall screen: ListView only builds what is on screen, and these tests look at whole lists.
  tester.view
    ..physicalSize = const Size(800, 3000)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        billingRepositoryProvider.overrideWithValue(repo),
        currentUserProvider.overrideWithValue(null),
      ],
      child: MaterialApp(
        theme: AppTheme.light,
        locale: const Locale('id'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: page,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

  testWidgets('shows the balance and the bills with their status', (tester) async {
    final repo = FakeBillingRepository(
      balance: const UnitBalance(
        unpaidCount: 2,
        unpaidTotal: 300000,
        pendingTotal: 150000,
        waiverPendingTotal: 0,
        creditBalance: 0,
        remainingTotal: 250000,
      ),
      pages: [
        BillsBatch(
          bills: [
            bill('dec'),
            bill('nov', period: '2026-11-01', status: 'paid'),
            bill('oct', period: '2026-10-01', paid: 50000),
          ],
          hasMore: false,
        ),
      ],
    );
    await pump(tester, repo, const BillsPage());

    expect(find.text('Rp 250.000'), findsOneWidget);
    expect(find.text('2 tagihan'), findsOneWidget);
    expect(find.text('Menunggu verifikasi'), findsOneWidget);
    expect(find.text('IPL Desember 2026'), findsOneWidget);
    expect(find.text('IPL November 2026'), findsOneWidget);
    expect(find.text('Belum bayar'), findsOneWidget);
    expect(find.text('Lunas'), findsOneWidget);
    // Paid in part shows as an installment, with how much is in.
    expect(find.text('Dicicil'), findsOneWidget);
    expect(find.text('Sudah dibayar Rp 50.000 dari Rp 150.000'), findsOneWidget);
    expect(find.text('Jatuh tempo 10 Des 2026'), findsNWidgets(3));
  });

  testWidgets('amounts are read as rupiah, not letter by letter', (tester) async {
    final handle = tester.ensureSemantics();
    await pump(
      tester,
      FakeBillingRepository(
        pages: [
          BillsBatch(bills: [bill('dec')], hasMore: false),
        ],
      ),
      const BillsPage(),
    );

    // Each bill is one TalkBack stop, so the amount is part of a longer merged label.
    expect(find.bySemanticsLabel(RegExp('150.000 rupiah')), findsWidgets);
    handle.dispose();
  });

  testWidgets('says so when everything is paid', (tester) async {
    final repo = FakeBillingRepository(
      balance: const UnitBalance(
        unpaidCount: 0,
        unpaidTotal: 0,
        pendingTotal: 0,
        waiverPendingTotal: 0,
        creditBalance: 25000,
        remainingTotal: 0,
      ),
      pages: [
        BillsBatch(bills: [bill('dec', status: 'paid')], hasMore: false),
      ],
    );
    await pump(tester, repo, const BillsPage());

    expect(find.text('Semua tagihan sudah lunas.'), findsOneWidget);
    expect(find.text('Saldo deposit'), findsOneWidget);
    expect(find.text('Rp 25.000'), findsOneWidget);
  });

  testWidgets('explains an account without a house', (tester) async {
    await pump(tester, FakeBillingRepository(units: const []), const BillsPage());
    expect(find.textContaining('belum terhubung ke rumah'), findsOneWidget);
  });

  testWidgets('shows an empty state when the house has no bills', (tester) async {
    await pump(tester, FakeBillingRepository(), const BillsPage());
    expect(find.text('Belum ada tagihan.'), findsOneWidget);
  });

  testWidgets('loads older bills on demand', (tester) async {
    final repo = FakeBillingRepository(
      pages: [
        BillsBatch(bills: [bill('dec')], hasMore: true),
        BillsBatch(bills: [bill('nov', period: '2026-11-01')], hasMore: false),
      ],
    );
    await pump(tester, repo, const BillsPage());

    expect(find.text('IPL November 2026'), findsNothing);
    await tester.tap(find.text('Muat lebih banyak'));
    await tester.pumpAndSettle();

    expect(find.text('IPL Desember 2026'), findsOneWidget);
    expect(find.text('IPL November 2026'), findsOneWidget);
    expect(find.text('Muat lebih banyak'), findsNothing);
    // The second request continued after the first bill.
    expect(repo.requestedOffsets, [0, 1]);
  });

  testWidgets('a failed first load can be retried', (tester) async {
    final repo = FakeBillingRepository(
      failBills: true,
      pages: [
        BillsBatch(bills: [bill('dec')], hasMore: false),
      ],
    );
    await pump(tester, repo, const BillsPage());

    expect(find.text('Tagihan gagal dimuat.'), findsOneWidget);
    repo.failBills = false;
    repo.requestedOffsets.clear();
    await tester.tap(find.text('Coba lagi'));
    await tester.pumpAndSettle();

    expect(find.text('IPL Desember 2026'), findsOneWidget);
  });

  testWidgets('offers a house picker only when there are several', (tester) async {
    await pump(tester, FakeBillingRepository(), const BillsPage());
    expect(find.byType(DropdownButtonFormField<String>), findsNothing);

    await pump(
      tester,
      FakeBillingRepository(
        units: const [
          BillingUnit(id: 'u1', label: 'C-12'),
          BillingUnit(id: 'u2', label: 'D-03'),
        ],
      ),
      const BillsPage(),
    );
    expect(find.byType(DropdownButtonFormField<String>), findsOneWidget);
  });

  testWidgets('home shows the balance and the oldest unpaid bill first', (tester) async {
    final repo = FakeBillingRepository(
      pages: [
        BillsBatch(
          bills: [
            bill('dec'),
            bill('oct', period: '2026-10-01'),
          ],
          hasMore: false,
        ),
      ],
    );
    await pump(tester, repo, const HomePage());

    expect(find.text('Tagihan rumah'), findsOneWidget);
    expect(find.text('Rp 150.000'), findsWidgets);
    expect(find.text('Tagihan berikutnya'), findsOneWidget);
    expect(find.text('IPL Oktober 2026'), findsOneWidget);
    expect(find.text('IPL Desember 2026'), findsNothing);
  });
}
