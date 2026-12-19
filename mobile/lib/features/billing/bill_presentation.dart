import 'package:flutter/widgets.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/format/format.dart';
import '../../core/widgets/status_badge.dart';
import '../../l10n/app_localizations.dart';
import 'bill.dart';

/// Colour, icon and label for a bill status, from the table in docs/03 section 2.4 (same as web).
({StatusTone tone, IconData icon, String label}) billStatusStyle(AppLocalizations l10n, Bill bill) {
  // A bill paid in part is still unpaid in the database; saying so is what makes installments clear (D60).
  if (bill.status == BillStatus.unpaid && bill.isPartlyPaid) {
    return (
      tone: StatusTone.warning,
      icon: LucideIcons.circleDot,
      label: l10n.billStatusInstallment,
    );
  }
  return switch (bill.status) {
    BillStatus.unpaid => (
      tone: StatusTone.danger,
      icon: LucideIcons.circleAlert,
      label: l10n.billStatusUnpaid,
    ),
    BillStatus.pendingVerification => (
      tone: StatusTone.warning,
      icon: LucideIcons.clock,
      label: l10n.billStatusPendingVerification,
    ),
    BillStatus.waiverPending => (
      tone: StatusTone.warning,
      icon: LucideIcons.hourglass,
      label: l10n.billStatusWaiverPending,
    ),
    BillStatus.paid => (
      tone: StatusTone.success,
      icon: LucideIcons.circleCheck,
      label: l10n.billStatusPaid,
    ),
    BillStatus.waived => (
      tone: StatusTone.info,
      icon: LucideIcons.handHeart,
      label: l10n.billStatusWaived,
    ),
    BillStatus.cancelled || BillStatus.unknown => (
      tone: StatusTone.neutral,
      icon: LucideIcons.circleSlash,
      label: l10n.billStatusCancelled,
    ),
  };
}

/// `IPL Desember 2026`, or the description, or the bill type when there is none.
String billTitle(AppLocalizations l10n, Bill bill) {
  final period = bill.period;
  if (bill.type == BillType.ipl && period != null) return l10n.billIplTitle(formatPeriod(period));
  final description = bill.description?.trim();
  if (description != null && description.isNotEmpty) return description;
  return switch (bill.type) {
    BillType.assetRental => l10n.billTypeAssetRental,
    _ => l10n.billTypeLevy,
  };
}
