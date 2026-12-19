import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/redirect.dart';
import '../../core/supabase/app_exception.dart';
import '../../core/widgets/error_state.dart';
import '../../l10n/app_localizations.dart';
import '../billing/bill_widgets.dart';
import '../billing/billing_providers.dart';
import '../billing/bill.dart';

/// Resident home: greeting, what the house owes, and the next bill. Announcements, events and
/// the emergency button arrive with TM2.06 and TM2.09.
class HomePage extends ConsumerWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final user = ref.watch(currentUserProvider);
    final name = (user?.userMetadata?['full_name'] as String?) ?? user?.email ?? '';
    final unit = ref.watch(currentUnitProvider);

    return Scaffold(
      appBar: AppBar(title: Text(l10n.homeTitle)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(l10n.homeGreeting(name), style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 16),
            unit.when(
              loading: () => const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (error, _) => ErrorState(
                message: messageForKey(l10n, AppException.from(error).messageKey),
                onRetry: () => ref.invalidate(billingUnitsProvider),
              ),
              data: (current) =>
                  current == null ? Text(l10n.homeNoUnit) : _BillingSummary(unitId: current.id),
            ),
          ],
        ),
      ),
    );
  }
}

class _BillingSummary extends ConsumerWidget {
  const _BillingSummary({required this.unitId});

  final String unitId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final balance = ref.watch(unitBalanceProvider(unitId));
    final next = ref.watch(billsProvider(unitId)).value?.bills;
    final nextBill = next == null ? null : pickNextBillToPay(next);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(l10n.homeBillsTitle, style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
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
        if (nextBill != null) ...[
          const SizedBox(height: 16),
          Text(l10n.homeNextBill, style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          BillTile(bill: nextBill, onTap: () => context.go(Routes.bills)),
        ],
        const SizedBox(height: 16),
        OutlinedButton(onPressed: () => context.go(Routes.bills), child: Text(l10n.homeSeeBills)),
      ],
    );
  }
}
