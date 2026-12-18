import { describe, expect, it } from 'vitest';
import {
  validateAllocationRows,
  billRemaining,
  checkInstallmentAmount,
  fixedPartAmount,
  quickAmounts,
  installmentPositions,
  receiptInstallment,
} from './installments';

describe('installments helpers', () => {
  it('reads what is still owed, treating a missing paid_amount as nothing paid', () => {
    expect(billRemaining({ amount: 150000, paid_amount: 120000 })).toBe(30000);
    expect(billRemaining({ amount: 150000 })).toBe(150000);
  });

  it('splits the balance into equal parts rounded down', () => {
    expect(fixedPartAmount(150000, 4, 10000)).toBe(37500);
    expect(fixedPartAmount(100000, 3, 10000)).toBe(33333);
  });

  it('never goes below the minimum or above what is left', () => {
    expect(fixedPartAmount(30000, 12, 10000)).toBe(10000);
    expect(fixedPartAmount(8000, 2, 10000)).toBe(8000);
    expect(fixedPartAmount(0, 4, 10000)).toBe(0);
  });

  it('accepts an amount within the limits', () => {
    expect(checkInstallmentAmount(50000, 150000, 10000)).toBe('ok');
  });

  it('refuses empty, fractional, zero or negative amounts', () => {
    expect(checkInstallmentAmount(null, 150000, 10000)).toBe('invalid');
    expect(checkInstallmentAmount(0, 150000, 10000)).toBe('invalid');
    expect(checkInstallmentAmount(1.5, 150000, 10000)).toBe('invalid');
  });

  it('refuses more than what is left', () => {
    expect(checkInstallmentAmount(150001, 150000, 10000)).toBe('above_remaining');
  });

  it('refuses a part under the minimum but lets the closing part through', () => {
    expect(checkInstallmentAmount(5000, 150000, 10000)).toBe('below_minimum');
    expect(checkInstallmentAmount(5000, 5000, 10000)).toBe('ok');
  });

  it('offers the whole balance and, when it meets the minimum, half of it', () => {
    expect(quickAmounts(150000, 10000)).toEqual({ full: 150000, half: 75000 });
    expect(quickAmounts(15000, 10000)).toEqual({ full: 15000, half: null });
  });
});

describe('validateAllocationRows', () => {
  const bills = [
    { id: 'a', remaining: 150000 },
    { id: 'b', remaining: 100000 },
  ];

  it('accepts a payment split over two months', () => {
    expect(
      validateAllocationRows(
        [
          { billId: 'a', amount: 100000 },
          { billId: 'b', amount: 50000 },
        ],
        bills,
        150000,
      ),
    ).toBeNull();
  });

  it('refuses no rows, the same month twice, a blank amount and a month over its balance', () => {
    expect(validateAllocationRows([], bills, 1000)).toBe('empty');
    expect(
      validateAllocationRows([{ billId: 'a', amount: 1 }, { billId: 'a', amount: 1 }], bills, 10),
    ).toBe('duplicate');
    expect(validateAllocationRows([{ billId: 'a', amount: null }], bills, 10)).toBe('invalid_amount');
    expect(validateAllocationRows([{ billId: 'b', amount: 100001 }], bills, 200000)).toBe('above_remaining');
  });

  it('refuses to allocate more than was paid', () => {
    expect(validateAllocationRows([{ billId: 'a', amount: 150000 }], bills, 100000)).toBe('above_payment');
  });
});

describe('installmentPositions', () => {
  const amounts = { b1: 150000, b2: 150000 };
  const pay = (id: string, status: string, at: string) => ({ id, status, created_at: at });

  it('numbers the payments toward a bill in order and tracks what is left', () => {
    const map = installmentPositions(
      [pay('p1', 'approved', '2026-12-01'), pay('p2', 'approved', '2026-12-10'), pay('p3', 'pending', '2026-12-18')],
      [
        { paymentId: 'p1', billId: 'b1', amount: 50000 },
        { paymentId: 'p2', billId: 'b1', amount: 50000 },
        { paymentId: 'p3', billId: 'b1', amount: 50000 },
      ],
      amounts,
    );
    expect(map.get('p1')).toEqual([{ billId: 'b1', number: 1, remaining: 100000 }]);
    expect(map.get('p2')).toEqual([{ billId: 'b1', number: 2, remaining: 50000 }]);
    expect(map.get('p3')).toEqual([{ billId: 'b1', number: 3, remaining: 0 }]);
  });

  it('ignores rejected and cancelled payments', () => {
    const map = installmentPositions(
      [pay('p1', 'rejected', '2026-12-01'), pay('p2', 'approved', '2026-12-10'), pay('p3', 'cancelled', '2026-12-11')],
      [
        { paymentId: 'p1', billId: 'b1', amount: 50000 },
        { paymentId: 'p2', billId: 'b1', amount: 50000 },
        { paymentId: 'p3', billId: 'b1', amount: 50000 },
      ],
      amounts,
    );
    expect(map.get('p2')).toEqual([{ billId: 'b1', number: 1, remaining: 100000 }]);
    expect(map.has('p1')).toBe(false);
    expect(map.has('p3')).toBe(false);
  });

  it('shows nothing for a payment that settles a whole bill at once', () => {
    const map = installmentPositions(
      [pay('p1', 'approved', '2026-12-01')],
      [{ paymentId: 'p1', billId: 'b1', amount: 150000 }],
      amounts,
    );
    expect(map.size).toBe(0);
  });

  it('keeps one payment that covers several bills separate per bill', () => {
    const map = installmentPositions(
      [pay('p1', 'approved', '2026-12-01'), pay('p2', 'approved', '2026-12-02')],
      [
        { paymentId: 'p1', billId: 'b1', amount: 150000 },
        { paymentId: 'p1', billId: 'b2', amount: 100000 },
        { paymentId: 'p2', billId: 'b2', amount: 50000 },
      ],
      amounts,
    );
    expect(map.get('p1')).toEqual([{ billId: 'b2', number: 1, remaining: 50000 }]);
    expect(map.get('p2')).toEqual([{ billId: 'b2', number: 2, remaining: 0 }]);
  });
});

describe('receiptInstallment', () => {
  it('describes a part payment', () => {
    expect(
      receiptInstallment({ amount: 50000, bill_amount: 150000, installment_no: 1, remaining: 100000, is_settled: false }),
    ).toEqual({ number: 1, remaining: 100000, settled: false });
  });

  it('marks the payment that settles the bill', () => {
    expect(
      receiptInstallment({ amount: 50000, bill_amount: 150000, installment_no: 3, remaining: 0, is_settled: true }),
    ).toEqual({ number: 3, remaining: 0, settled: true });
  });

  it('is empty for a bill paid in one go and for old receipts', () => {
    expect(
      receiptInstallment({ amount: 150000, bill_amount: 150000, installment_no: 1, remaining: 0, is_settled: true }),
    ).toBeNull();
    expect(receiptInstallment({ amount: 150000 })).toBeNull();
  });
});
