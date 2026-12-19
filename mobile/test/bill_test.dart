import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/features/billing/bill.dart';

Map<String, dynamic> row({
  String id = 'b1',
  String status = 'unpaid',
  String type = 'ipl',
  String? period = '2026-12-01',
  int amount = 150000,
  int paid = 0,
  bool advance = false,
}) => {
  'id': id,
  'unit_id': 'u1',
  'bill_type': type,
  'period': period,
  'description': null,
  'amount': amount,
  'paid_amount': paid,
  'due_date': '2026-12-10',
  'status': status,
  'is_advance': advance,
};

void main() {
  group('Bill.fromJson', () {
    test('reads an IPL bill', () {
      final bill = Bill.fromJson(row());
      expect(bill.type, BillType.ipl);
      expect(bill.status, BillStatus.unpaid);
      expect(bill.amount, 150000);
      expect(bill.period, DateTime.utc(2026, 12, 1));
      expect(bill.dueDate, DateTime.utc(2026, 12, 10));
      expect(bill.isAdvance, isFalse);
    });

    test('tolerates values the app has not heard of', () {
      final bill = Bill.fromJson(row(status: 'refunded', type: 'donation'));
      expect(bill.status, BillStatus.unknown);
      expect(bill.type, BillType.unknown);
    });

    test('a levy has no period', () {
      expect(Bill.fromJson(row(type: 'levy', period: null)).period, isNull);
    });

    test('a date-only value is never shifted by a time zone', () {
      expect(parseDateOnly('2026-12-31'), DateTime.utc(2026, 12, 31));
      expect(parseDateOnly('2026-12-31T23:00:00Z'), DateTime.utc(2026, 12, 31));
      expect(parseDateOnly('nope'), isNull);
      expect(parseDateOnly(null), isNull);
    });
  });

  group('installments (D60)', () {
    test('partly paid is detected and the remainder computed', () {
      final bill = Bill.fromJson(row(paid: 50000));
      expect(bill.isPartlyPaid, isTrue);
      expect(bill.remaining, 100000);
    });

    test('unpaid and fully paid bills are not partly paid', () {
      expect(Bill.fromJson(row()).isPartlyPaid, isFalse);
      expect(Bill.fromJson(row(paid: 150000, status: 'paid')).isPartlyPaid, isFalse);
      expect(Bill.fromJson(row(paid: 150000, status: 'paid')).remaining, 0);
    });
  });

  group('UnitBalance.fromJson', () {
    test('uses remaining_total when the server sends it', () {
      final balance = UnitBalance.fromJson({
        'unpaid_count': 2,
        'unpaid_total': 300000,
        'pending_total': 150000,
        'waiver_pending_total': 0,
        'credit_balance': 5000,
        'remaining_total': 250000,
      });
      expect(balance.remainingTotal, 250000);
      expect(balance.pendingTotal, 150000);
      expect(balance.creditBalance, 5000);
      expect(balance.isSettled, isFalse);
    });

    test('falls back to the unpaid total before installments exist', () {
      final balance = UnitBalance.fromJson({'unpaid_count': 1, 'unpaid_total': 150000});
      expect(balance.remainingTotal, 150000);
    });

    test('is settled with nothing owed', () {
      expect(UnitBalance.fromJson({'unpaid_count': 0, 'unpaid_total': 0}).isSettled, isTrue);
      expect(UnitBalance.fromJson(const {}).isSettled, isTrue);
    });
  });

  group('pickNextBillToPay', () {
    Bill bill(String id, String period, {String status = 'unpaid', bool advance = false}) =>
        Bill.fromJson(row(id: id, period: period, status: status, advance: advance));

    test('the oldest issued unpaid bill wins, so arrears are not hidden', () {
      final next = pickNextBillToPay([
        bill('dec', '2026-12-01'),
        bill('oct', '2026-10-01'),
        bill('nov', '2026-11-01'),
      ]);
      expect(next?.id, 'oct');
    });

    test('a bill added early comes only after issued ones', () {
      final next = pickNextBillToPay([
        bill('jan-early', '2027-01-01', advance: true),
        bill('dec', '2026-12-01'),
      ]);
      expect(next?.id, 'dec');
      expect(pickNextBillToPay([bill('jan-early', '2027-01-01', advance: true)])?.id, 'jan-early');
    });

    test('ignores bills that are not unpaid, and returns null when nothing is owed', () {
      expect(
        pickNextBillToPay([
          bill('a', '2026-11-01', status: 'paid'),
          bill('b', '2026-12-01', status: 'pending_verification'),
        ]),
        isNull,
      );
      expect(pickNextBillToPay(const []), isNull);
    });
  });
}
