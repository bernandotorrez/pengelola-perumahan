import 'package:flutter/material.dart';

import '../../core/format/format.dart';
import '../../core/widgets/money_text.dart';
import '../../core/widgets/status_badge.dart';
import '../../l10n/app_localizations.dart';
import 'bill.dart';
import 'bill_presentation.dart';

/// One bill in a list.
class BillTile extends StatelessWidget {
  const BillTile({required this.bill, super.key, this.onTap});

  final Bill bill;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    final style = billStatusStyle(l10n, bill);
    final due = bill.dueDate;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          // One TalkBack stop per bill instead of five.
          child: MergeSemantics(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(billTitle(l10n, bill), style: theme.textTheme.titleMedium),
                    ),
                    const SizedBox(width: 8),
                    MoneyText(bill.amount, style: theme.textTheme.titleMedium),
                  ],
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    StatusBadge(label: style.label, tone: style.tone, icon: style.icon),
                    if (bill.isAdvance)
                      Text(l10n.billAdvanceTag, style: theme.textTheme.bodyMedium),
                  ],
                ),
                if (due != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    l10n.billDueOn(formatDateOnly(due)),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ],
                if (bill.isPartlyPaid) ...[
                  const SizedBox(height: 4),
                  Text(
                    l10n.billPaidSoFar(formatRupiah(bill.paidAmount), formatRupiah(bill.amount)),
                    style: theme.textTheme.bodyMedium,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// What the house owes, what is being checked, and credit.
class BalanceCard extends StatelessWidget {
  const BalanceCard({required this.balance, super.key});

  final UnitBalance balance;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final theme = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(l10n.billsOutstanding, style: theme.textTheme.bodyMedium),
            const SizedBox(height: 4),
            MoneyText(balance.remainingTotal, style: theme.textTheme.displaySmall),
            const SizedBox(height: 4),
            Text(
              balance.isSettled
                  ? l10n.billsAllPaid
                  : l10n.billsOutstandingCount(balance.unpaidCount),
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            if (balance.pendingTotal > 0) ...[
              const SizedBox(height: 12),
              _Line(label: l10n.billsPending, amount: balance.pendingTotal),
            ],
            if (balance.creditBalance > 0) ...[
              const SizedBox(height: 8),
              _Line(label: l10n.billsCredit, amount: balance.creditBalance),
            ],
          ],
        ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.label, required this.amount});

  final String label;
  final int amount;

  @override
  Widget build(BuildContext context) {
    return MergeSemantics(
      child: Row(
        children: [
          Expanded(child: Text(label)),
          MoneyText(amount, style: const TextStyle(fontWeight: FontWeight.w600)),
        ],
      ),
    );
  }
}
