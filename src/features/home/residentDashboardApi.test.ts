import { describe, expect, it } from 'vitest';
import {
  billBucket,
  buildBillSeries,
  buildCashSeries,
  endOfMonth,
  formatRelative,
  monthWindow,
  shapeCashSnapshot,
  totalBillSeries,
  type BillForSeries,
} from './residentDashboardApi';

// 14 Dec 2026, midday in Jakarta.
const NOW = new Date('2026-12-14T05:00:00Z');

describe('monthWindow', () => {
  it('lists the last 12 months oldest first and crosses the year boundary', () => {
    const months = monthWindow(NOW, 12);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe('2026-01-01');
    expect(months[11]).toBe('2026-12-01');
    expect(monthWindow(new Date('2027-02-10T05:00:00Z'), 4)).toEqual([
      '2026-11-01',
      '2026-12-01',
      '2027-01-01',
      '2027-02-01',
    ]);
  });

  it('uses Jakarta time at the month edge', () => {
    // 31 Dec 18:00 UTC is already 1 Jan in Jakarta.
    expect(monthWindow(new Date('2026-12-31T18:00:00Z'), 1)).toEqual(['2027-01-01']);
  });
});

describe('endOfMonth', () => {
  it('returns the last day including leap years', () => {
    expect(endOfMonth('2026-12-01')).toBe('2026-12-31');
    expect(endOfMonth('2028-02-01')).toBe('2028-02-29');
    expect(endOfMonth('2026-04-01')).toBe('2026-04-30');
  });
});

describe('buildBillSeries', () => {
  const bills: BillForSeries[] = [
    { period: '2026-12-01', due_date: '2026-12-10', status: 'unpaid' },
    { period: '2026-11-01', due_date: '2026-11-10', status: 'pending_verification' },
    { period: '2026-10-01', due_date: '2026-10-10', status: 'paid' },
    { period: '2026-09-01', due_date: '2026-09-10', status: 'waived' },
    { period: '2026-08-01', due_date: '2026-08-10', status: 'waiver_pending' },
    { period: '2026-07-01', due_date: '2026-07-10', status: 'cancelled' },
    { period: null, due_date: '2026-12-20', status: 'paid' },
    { period: '2025-03-01', due_date: '2025-03-10', status: 'unpaid' },
  ];

  it('always returns 12 points and groups statuses into paid, pending and unpaid', () => {
    const series = buildBillSeries(bills, NOW);
    expect(series).toHaveLength(12);
    const by = Object.fromEntries(series.map((point) => [point.period, point]));
    expect(by['2026-12-01']).toMatchObject({ paid: 1, pending: 0, unpaid: 1 });
    expect(by['2026-11-01']).toMatchObject({ paid: 0, pending: 1, unpaid: 0 });
    expect(by['2026-10-01']).toMatchObject({ paid: 1 });
    expect(by['2026-09-01']).toMatchObject({ paid: 1 });
    expect(by['2026-08-01']).toMatchObject({ pending: 1 });
  });

  it('ignores cancelled bills and bills older than the window', () => {
    const series = buildBillSeries(bills, NOW);
    expect(series.find((point) => point.period === '2026-07-01')).toMatchObject({
      paid: 0,
      pending: 0,
      unpaid: 0,
    });
    expect(totalBillSeries(series)).toEqual({ paid: 3, pending: 2, unpaid: 1 });
  });

  it('returns zeros for a house without bills', () => {
    expect(totalBillSeries(buildBillSeries([], NOW))).toEqual({ paid: 0, pending: 0, unpaid: 0 });
  });
});

describe('billBucket', () => {
  it('maps every status', () => {
    expect(billBucket('paid')).toBe('paid');
    expect(billBucket('waived')).toBe('paid');
    expect(billBucket('pending_verification')).toBe('pending');
    expect(billBucket('waiver_pending')).toBe('pending');
    expect(billBucket('unpaid')).toBe('unpaid');
    expect(billBucket('cancelled')).toBeNull();
  });
});

describe('cash series', () => {
  const trend = [
    { period: '2026-05-01', total_in: 999, total_out: 999 },
    { period: '2026-08-01', total_in: 1_000_000, total_out: 400_000 },
    { period: '2026-12-01', total_in: 1_500_000, total_out: 250_000 },
  ];

  it('keeps the last 6 months and fills the gaps with zero', () => {
    const series = buildCashSeries(trend, NOW);
    expect(series.map((point) => point.period)).toEqual([
      '2026-07-01',
      '2026-08-01',
      '2026-09-01',
      '2026-10-01',
      '2026-11-01',
      '2026-12-01',
    ]);
    expect(series[1]).toMatchObject({ income: 1_000_000, expense: 400_000 });
    expect(series[2]).toMatchObject({ income: 0, expense: 0 });
    expect(series[5]).toMatchObject({ income: 1_500_000, expense: 250_000 });
  });

  it('sums balances across accounts and totals the 6 months only', () => {
    const snapshot = shapeCashSnapshot(
      {
        balances: [
          { cash_account_id: 'a', name: 'Bank', type: 'bank', balance: 20_000_000 },
          { cash_account_id: 'b', name: 'Kas tunai', type: 'cash', balance: 1_500_000 },
        ],
        monthly_trend: trend,
        by_category: [],
        expenses: [],
      },
      NOW,
    );
    expect(snapshot.balance).toBe(21_500_000);
    expect(snapshot.totalIn).toBe(2_500_000);
    expect(snapshot.totalOut).toBe(650_000);
  });
});

describe('formatRelative', () => {
  it('writes Indonesian relative text', () => {
    expect(formatRelative('2026-12-14T03:00:00Z', NOW)).toMatch(/2 jam yang lalu/);
    expect(formatRelative('2026-12-11T05:00:00Z', NOW)).toMatch(/3 hari yang lalu/);
  });
});
