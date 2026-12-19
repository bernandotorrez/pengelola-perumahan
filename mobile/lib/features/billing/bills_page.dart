import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/supabase/app_exception.dart';
import '../../core/widgets/error_state.dart';
import '../../l10n/app_localizations.dart';
import 'bill_widgets.dart';
import 'billing_providers.dart';

/// Bills tab: the house's balance and its bills, newest first.
class BillsPage extends ConsumerWidget {
  const BillsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final unit = ref.watch(currentUnitProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.billsTitle)),
      body: SafeArea(
        child: unit.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => Center(
            child: ErrorState(
              message: messageForKey(l10n, AppException.from(error).messageKey),
              onRetry: () => ref.invalidate(billingUnitsProvider),
            ),
          ),
          data: (current) => current == null
              ? Padding(padding: const EdgeInsets.all(24), child: Text(l10n.billsNoUnit))
              : _UnitBills(unitId: current.id),
        ),
      ),
    );
  }
}

class _UnitBills extends ConsumerWidget {
  const _UnitBills({required this.unitId});

  final String unitId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final units = ref.watch(billingUnitsProvider).value ?? const [];
    final balance = ref.watch(unitBalanceProvider(unitId));
    final bills = ref.watch(billsProvider(unitId));

    Future<void> refresh() async {
      ref
        ..invalidate(unitBalanceProvider(unitId))
        ..invalidate(billsProvider(unitId));
      await ref.read(billsProvider(unitId).future);
    }

    return RefreshIndicator(
      onRefresh: refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        // Always scrollable so pull-to-refresh also works on a short or empty list.
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          if (units.length > 1) ...[
            DropdownButtonFormField<String>(
              initialValue: unitId,
              decoration: InputDecoration(labelText: l10n.billsUnitLabel),
              items: [for (final u in units) DropdownMenuItem(value: u.id, child: Text(u.label))],
              onChanged: (id) {
                if (id != null) ref.read(selectedUnitIdProvider.notifier).select(id);
              },
            ),
            const SizedBox(height: 16),
          ],
          balance.when(
            data: (value) => BalanceCard(balance: value),
            loading: () => const Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: CircularProgressIndicator()),
            ),
            error: (error, _) => ErrorState(
              message: messageForKey(l10n, AppException.from(error).messageKey),
              onRetry: () => ref.invalidate(unitBalanceProvider(unitId)),
            ),
          ),
          const SizedBox(height: 16),
          ...bills.when(
            data: (state) => [
              if (state.bills.isEmpty)
                Padding(padding: const EdgeInsets.all(16), child: Text(l10n.billsEmpty)),
              for (final bill in state.bills) ...[BillTile(bill: bill), const SizedBox(height: 12)],
              if (state.hasMore)
                Center(
                  child: OutlinedButton(
                    onPressed: state.loadingMore
                        ? null
                        : () => ref.read(billsProvider(unitId).notifier).loadMore(),
                    child: Text(
                      state.loadingMore
                          ? l10n.commonLoading
                          : state.loadMoreFailed
                          ? l10n.commonRetry
                          : l10n.commonLoadMore,
                    ),
                  ),
                ),
            ],
            loading: () => const [
              Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              ),
            ],
            error: (error, _) => [
              ErrorState(
                message: l10n.billsLoadError,
                onRetry: () => ref.invalidate(billsProvider(unitId)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
