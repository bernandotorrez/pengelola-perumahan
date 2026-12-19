/// Status of a bill (`public.bill_status`). New values from the server become [unknown] instead
/// of crashing the app.
enum BillStatus {
  unpaid('unpaid'),
  pendingVerification('pending_verification'),
  waiverPending('waiver_pending'),
  paid('paid'),
  waived('waived'),
  cancelled('cancelled'),
  unknown('');

  const BillStatus(this.wire);
  final String wire;

  static BillStatus parse(Object? value) =>
      values.firstWhere((s) => s.wire == value, orElse: () => BillStatus.unknown);

  /// The resident still owes this bill.
  bool get isOpen => this == unpaid;
}

/// `public.bill_type`.
enum BillType {
  ipl,
  levy,
  assetRental,
  unknown;

  static BillType parse(Object? value) => switch (value) {
    'ipl' => ipl,
    'levy' => levy,
    'asset_rental' => assetRental,
    _ => unknown,
  };
}

int _int(Object? value) => value is num ? value.toInt() : 0;

/// A date-only column (`2026-12-01`) as a plain date. Never shifted by a time zone: a billing
/// period is a calendar month, not an instant.
DateTime? parseDateOnly(Object? value) {
  if (value is! String || value.length < 10) return null;
  final year = int.tryParse(value.substring(0, 4));
  final month = int.tryParse(value.substring(5, 7));
  final day = int.tryParse(value.substring(8, 10));
  if (year == null || month == null || day == null) return null;
  return DateTime.utc(year, month, day);
}

class Bill {
  const Bill({
    required this.id,
    required this.unitId,
    required this.type,
    required this.period,
    required this.description,
    required this.amount,
    required this.paidAmount,
    required this.dueDate,
    required this.status,
    required this.isAdvance,
  });

  factory Bill.fromJson(Map<String, dynamic> json) => Bill(
    id: json['id'] as String,
    unitId: json['unit_id'] as String,
    type: BillType.parse(json['bill_type']),
    period: parseDateOnly(json['period']),
    description: json['description'] as String?,
    amount: _int(json['amount']),
    paidAmount: _int(json['paid_amount']),
    dueDate: parseDateOnly(json['due_date']),
    status: BillStatus.parse(json['status']),
    isAdvance: json['is_advance'] == true,
  );

  /// Columns the app reads, so a table with more columns costs nothing extra.
  static const columns =
      'id, unit_id, bill_type, period, description, amount, paid_amount, due_date, status, is_advance';

  final String id;
  final String unitId;
  final BillType type;

  /// First day of the billed month (IPL only).
  final DateTime? period;
  final String? description;

  /// Rupiah.
  final int amount;

  /// Rupiah approved so far; less than [amount] and above zero means an installment plan (D60).
  final int paidAmount;
  final DateTime? dueDate;
  final BillStatus status;

  /// Added early by the resident ("bayar di muka", D51), not issued by the treasurer.
  final bool isAdvance;

  int get remaining => (amount - paidAmount).clamp(0, amount);

  bool get isPartlyPaid => paidAmount > 0 && paidAmount < amount;
}

/// Result of `get_unit_balance` (docs/07): what a house owes, what is being checked, and credit.
class UnitBalance {
  const UnitBalance({
    required this.unpaidCount,
    required this.unpaidTotal,
    required this.pendingTotal,
    required this.waiverPendingTotal,
    required this.creditBalance,
    required this.remainingTotal,
  });

  factory UnitBalance.fromJson(Map<String, dynamic> json) {
    final unpaidTotal = _int(json['unpaid_total']);
    return UnitBalance(
      unpaidCount: _int(json['unpaid_count']),
      unpaidTotal: unpaidTotal,
      pendingTotal: _int(json['pending_total']),
      waiverPendingTotal: _int(json['waiver_pending_total']),
      creditBalance: _int(json['credit_balance']),
      // `remaining_total` exists once installments do; before that the unpaid total is the same thing.
      remainingTotal: json['remaining_total'] == null ? unpaidTotal : _int(json['remaining_total']),
    );
  }

  final int unpaidCount;
  final int unpaidTotal;
  final int pendingTotal;
  final int waiverPendingTotal;
  final int creditBalance;

  /// What is still owed after installments already paid.
  final int remainingTotal;

  bool get isSettled => unpaidCount == 0 && remainingTotal == 0;
}

/// A house the signed-in user may see bills for (row of `public.units`, filtered by RLS).
class BillingUnit {
  const BillingUnit({required this.id, required this.label});

  factory BillingUnit.fromJson(Map<String, dynamic> json) =>
      BillingUnit(id: json['id'] as String, label: json['label'] as String? ?? '');

  final String id;
  final String label;
}

/// One page of bills.
class BillsBatch {
  const BillsBatch({required this.bills, required this.hasMore});
  final List<Bill> bills;
  final bool hasMore;
}

/// The bill the home card highlights, same rule as the web (`src/features/home/pickIplToPay.ts`):
/// the oldest unpaid bill the treasurer issued comes first so arrears are not hidden by a newer
/// one; a bill the resident added early comes after those. Null when nothing is unpaid.
Bill? pickNextBillToPay(List<Bill> bills) {
  int byPeriod(Bill a, Bill b) =>
      (a.period ?? DateTime.utc(9999)).compareTo(b.period ?? DateTime.utc(9999));
  final unpaid = bills.where((b) => b.status == BillStatus.unpaid).toList();
  final issued = unpaid.where((b) => !b.isAdvance).toList()..sort(byPeriod);
  final early = unpaid.where((b) => b.isAdvance).toList()..sort(byPeriod);
  if (issued.isNotEmpty) return issued.first;
  if (early.isNotEmpty) return early.first;
  return null;
}
