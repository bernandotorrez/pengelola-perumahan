import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import 'bill.dart';
import 'billing_repository.dart';

final billingRepositoryProvider = Provider<BillingRepository>(
  (ref) => SupabaseBillingRepository(ref.watch(supabaseProvider)),
);

final billingUnitsProvider = FutureProvider<List<BillingUnit>>(
  (ref) => ref.watch(billingRepositoryProvider).listUnits(),
);

/// Which house the bills screen shows. Null means "the first one".
class SelectedUnitNotifier extends Notifier<String?> {
  @override
  String? build() => null;

  void select(String unitId) => state = unitId;
}

final selectedUnitIdProvider = NotifierProvider<SelectedUnitNotifier, String?>(
  SelectedUnitNotifier.new,
);

/// The house in use: the chosen one if it still exists, otherwise the first. Null when the account
/// has no house.
final currentUnitProvider = Provider<AsyncValue<BillingUnit?>>((ref) {
  final selected = ref.watch(selectedUnitIdProvider);
  return ref.watch(billingUnitsProvider).whenData((units) {
    if (units.isEmpty) return null;
    return units.firstWhere((u) => u.id == selected, orElse: () => units.first);
  });
});

final unitBalanceProvider = FutureProvider.family<UnitBalance, String>(
  (ref, unitId) => ref.watch(billingRepositoryProvider).getBalance(unitId),
);

/// Bills loaded so far plus whether more exist.
class BillsState {
  const BillsState({
    required this.bills,
    required this.hasMore,
    this.loadingMore = false,
    this.loadMoreFailed = false,
  });

  final List<Bill> bills;
  final bool hasMore;
  final bool loadingMore;
  final bool loadMoreFailed;

  BillsState copyWith({
    List<Bill>? bills,
    bool? hasMore,
    bool? loadingMore,
    bool? loadMoreFailed,
  }) => BillsState(
    bills: bills ?? this.bills,
    hasMore: hasMore ?? this.hasMore,
    loadingMore: loadingMore ?? this.loadingMore,
    loadMoreFailed: loadMoreFailed ?? this.loadMoreFailed,
  );
}

class BillsNotifier extends AsyncNotifier<BillsState> {
  BillsNotifier(this.unitId);

  final String unitId;

  @override
  Future<BillsState> build() async {
    final page = await ref.watch(billingRepositoryProvider).listBills(unitId);
    return BillsState(bills: page.bills, hasMore: page.hasMore);
  }

  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || !current.hasMore || current.loadingMore) return;
    state = AsyncData(current.copyWith(loadingMore: true, loadMoreFailed: false));
    try {
      final page = await ref
          .read(billingRepositoryProvider)
          .listBills(unitId, offset: current.bills.length);
      state = AsyncData(
        BillsState(bills: [...current.bills, ...page.bills], hasMore: page.hasMore),
      );
    } on Object {
      // Keep what is already on screen and let the user retry the button.
      state = AsyncData(current.copyWith(loadingMore: false, loadMoreFailed: true));
    }
  }
}

final billsProvider = AsyncNotifierProvider.family<BillsNotifier, BillsState, String>(
  BillsNotifier.new,
);
