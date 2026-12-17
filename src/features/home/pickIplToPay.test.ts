import { describe, expect, it } from 'vitest';
import { pickIplToPay } from './pickIplToPay';

const bill = (period: string, status: string, is_advance = false) => ({
  period, status, is_advance, amount: 150000, due_date: `${period.slice(0, 7)}-10`,
});

describe('pickIplToPay', () => {
  it('shows the oldest unpaid bill first, so arrears are not hidden by a newer bill', () => {
    const rows = [bill('2027-01-01', 'unpaid'), bill('2026-11-01', 'unpaid'), bill('2026-12-01', 'paid')];
    expect(pickIplToPay(rows, '2026-12-01')?.period).toBe('2026-11-01');
  });

  it('shows a bill opened for next month as soon as nothing older is unpaid', () => {
    const rows = [bill('2026-12-01', 'paid'), bill('2027-01-01', 'unpaid')];
    expect(pickIplToPay(rows, '2026-12-01')?.period).toBe('2027-01-01');
  });

  it('falls back to this month\'s bill when it is paid or being verified', () => {
    expect(pickIplToPay([bill('2026-12-01', 'paid')], '2026-12-01')?.status).toBe('paid');
    expect(pickIplToPay([bill('2026-12-01', 'pending_verification')], '2026-12-01')?.status).toBe(
      'pending_verification',
    );
  });

  it('shows a bill the treasurer issued before one the resident added early ("bayar di muka")', () => {
    const rows = [bill('2027-01-01', 'unpaid', true), bill('2027-02-01', 'unpaid')];
    expect(pickIplToPay(rows, '2026-12-01')?.period).toBe('2027-02-01');
  });

  it('shows the oldest advance bill when nothing the treasurer issued is waiting', () => {
    const rows = [bill('2027-02-01', 'unpaid', true), bill('2027-01-01', 'unpaid', true), bill('2026-12-01', 'paid')];
    expect(pickIplToPay(rows, '2026-12-01')?.period).toBe('2027-01-01');
  });

  it('is null when there is nothing to pay and no bill for this month', () => {
    expect(pickIplToPay([], '2026-12-01')).toBeNull();
    expect(pickIplToPay([bill('2026-10-01', 'paid')], '2026-12-01')).toBeNull();
  });
});
