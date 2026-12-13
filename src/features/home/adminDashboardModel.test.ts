import { describe, expect, it } from 'vitest';
import type { AppRole } from '@/features/auth/types';
import type { ComplianceDashboardData } from '@/features/finance/api';
import { makeClaims } from '@/test/factories';
import {
  ageGroupRows,
  availableKpis,
  billStatusSegments,
  cashFlowPoints,
  complianceDelta,
  complianceTrendPoints,
  currentMonthRange,
  currentPeriod,
  getDashboardAccess,
  greetingKey,
  parseAdminSummary,
  pickQuickAccess,
  relativeTime,
  selectCharts,
  selectKpis,
  topArrearsBlocks,
  totalCashBalance,
} from './adminDashboardModel';

const claimsFor = (...roles: AppRole[]) =>
  makeClaims({ roles, rt_scopes: roles.includes('ketua_rt') ? ['rt-1'] : [], household_id: null });

const kpisFor = (...roles: AppRole[]) =>
  selectKpis(roles, availableKpis(getDashboardAccess(claimsFor(...roles))));
const chartsFor = (...roles: AppRole[]) => selectCharts(getDashboardAccess(claimsFor(...roles)));

describe('getDashboardAccess admin panels', () => {
  it('gives system administration to the system admin only, activity to the chairman as well', () => {
    expect(getDashboardAccess(claimsFor('super_admin'))).toMatchObject({ system: true, activity: true });
    expect(getDashboardAccess(claimsFor('ketua_rw'))).toMatchObject({ system: false, activity: true });
    for (const role of ['ketua_rt', 'bendahara', 'sekretaris', 'koordinator_security'] as const) {
      expect(getDashboardAccess(claimsFor(role))).toMatchObject({ system: false, activity: false });
    }
  });
});

describe('getDashboardAccess', () => {
  it('limits finance data to finance roles and RT heads', () => {
    expect(getDashboardAccess(claimsFor('bendahara')).compliance).toBe(true);
    expect(getDashboardAccess(claimsFor('ketua_rt')).compliance).toBe(true);
    expect(getDashboardAccess(claimsFor('sekretaris')).compliance).toBe(false);
    expect(getDashboardAccess(claimsFor('koordinator_security')).compliance).toBe(false);
  });

  it('lets only the cash roles read the cash summary', () => {
    for (const role of ['bendahara', 'ketua_rw', 'super_admin', 'sekretaris'] as const) {
      expect(getDashboardAccess(claimsFor(role)).cash).toBe(true);
    }
    expect(getDashboardAccess(claimsFor('ketua_rt')).cash).toBe(false);
    expect(getDashboardAccess(claimsFor('koordinator_security')).cash).toBe(false);
  });

  it('marks a ketua_rt without an estate-wide role as RT scoped', () => {
    expect(getDashboardAccess(claimsFor('ketua_rt')).rtScoped).toBe(true);
    expect(getDashboardAccess(claimsFor('ketua_rt', 'bendahara')).rtScoped).toBe(false);
    expect(getDashboardAccess(claimsFor('bendahara')).rtScoped).toBe(false);
  });

  it('keeps the queue rules of the previous dashboard', () => {
    const rt = getDashboardAccess(claimsFor('ketua_rt'));
    expect(rt.queueHouseholds).toBe(true);
    expect(rt.canVerifyHouseholds).toBe(true);
    expect(rt.estateHouseholds).toBe(false);
    expect(getDashboardAccess(makeClaims({ roles: ['ketua_rt'], rt_scopes: [] })).queueHouseholds).toBe(false);
    const treasurer = getDashboardAccess(claimsFor('bendahara'));
    expect(treasurer.queuePayments).toBe(true);
    expect(treasurer.canVerifyPayments).toBe(true);
    expect(treasurer.queueHouseholds).toBe(false);
    expect(treasurer.queueAnnouncements).toBe(false);
    expect(getDashboardAccess(claimsFor('ketua_rw')).canVerifyPayments).toBe(false);
    expect(getDashboardAccess(claimsFor('ketua_rw')).queueExpenses).toBe(true);
  });

  it('allows announcements to be created by the same roles as the announcements page', () => {
    for (const role of ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris', 'koordinator_security'] as const) {
      expect(getDashboardAccess(claimsFor(role)).canManageNews).toBe(true);
    }
    expect(getDashboardAccess(claimsFor('bendahara')).canManageNews).toBe(false);
  });

  it('gives no access to a signed-out user', () => {
    const access = getDashboardAccess(null);
    expect(access.compliance || access.cash || access.population || access.panic).toBe(false);
  });
});

describe('selectKpis', () => {
  it('shows finance tiles to the treasurer and no security or arrears-free community tiles', () => {
    expect(kpisFor('bendahara')).toEqual([
      'compliance',
      'collected',
      'arrears',
      'cash',
      'pendingPayments',
      'tickets',
    ]);
  });

  it('shows community tiles to the secretary and nothing about arrears', () => {
    const ids = kpisFor('sekretaris');
    expect(ids).toEqual(['reports', 'drafts', 'events', 'meetings', 'pendingHouseholds', 'tickets']);
    expect(ids).not.toContain('arrears');
    expect(ids).not.toContain('collected');
  });

  it('shows security tiles to the security coordinator', () => {
    expect(kpisFor('koordinator_security')).toEqual(['panic', 'visitors', 'guards', 'reports', 'drafts']);
  });

  it('scopes the RT head to RT finance tiles without cash, visitors or guards', () => {
    const ids = kpisFor('ketua_rt');
    expect(ids).toContain('compliance');
    expect(ids).not.toContain('cash');
    expect(ids).not.toContain('visitors');
    expect(ids).not.toContain('guards');
  });

  it('caps the row at eight tiles and leads with panic for roles that can read it', () => {
    const ids = kpisFor('super_admin');
    expect(ids).toHaveLength(8);
    expect(ids[0]).toBe('panic');
  });

  it('merges tiles for a user with several roles without duplicates', () => {
    const ids = kpisFor('bendahara', 'sekretaris');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('cash');
    expect(ids).toContain('drafts');
  });

  it('drops tiles whose source the caller marks unavailable', () => {
    expect(selectKpis(['super_admin'], new Set(['compliance', 'cash']))).toEqual(['compliance', 'cash']);
  });
});

describe('selectCharts', () => {
  it('gives the treasurer finance, cash and population charts but no community charts', () => {
    expect(chartsFor('bendahara')).toEqual([
      'complianceTrend',
      'cashFlow',
      'billStatus',
      'topArrears',
      'populationRt',
      'populationAge',
      'ticketStatus',
    ]);
  });

  it('keeps arrears and cash charts away from the secretary', () => {
    const charts = chartsFor('sekretaris');
    expect(charts).not.toContain('topArrears');
    expect(charts).not.toContain('complianceTrend');
    expect(charts).toContain('cashFlow');
    expect(charts).toContain('reportStatus');
    expect(charts).toContain('ticketStatus');
  });

  it('gives the RT head finance charts but no cash chart', () => {
    const charts = chartsFor('ketua_rt');
    expect(charts).toContain('complianceTrend');
    expect(charts).not.toContain('cashFlow');
  });

  it('gives the security coordinator only population and report charts', () => {
    expect(chartsFor('koordinator_security')).toEqual(['populationRt', 'populationAge', 'reportStatus']);
  });
});

describe('parseAdminSummary', () => {
  it('keeps sections the role may not read as null', () => {
    const summary = parseAdminSummary({
      reports: null,
      tickets: { open: 2, scheduled: 1, in_progress: 3, done: 9, cancelled: 0 },
      panic: null,
      visitors: null,
      guards: null,
    });
    expect(summary.reports).toBeNull();
    expect(summary.panic).toBeNull();
    expect(summary.tickets).toEqual({ open: 2, scheduled: 1, in_progress: 3, done: 9, cancelled: 0 });
  });

  it('coerces counts and survives malformed input', () => {
    expect(parseAdminSummary(null)).toEqual({
      reports: null,
      tickets: null,
      panic: null,
      visitors: null,
      guards: null,
    });
    const summary = parseAdminSummary({ panic: { active: '2' }, guards: { on_duty: 4 }, visitors: { inside: -3 } });
    expect(summary.panic).toEqual({ active: 2, acknowledged: 0 });
    expect(summary.guards).toEqual({ onDuty: 4 });
    expect(summary.visitors).toEqual({ inside: 0, overdue: 0 });
  });
});

describe('quick access', () => {
  const paths = (...roles: AppRole[]) => pickQuickAccess(claimsFor(...roles)).map((item) => item.to);

  it('picks at most eight pages in the treasurer priority order', () => {
    expect(paths('bendahara')).toEqual([
      '/admin/tagihan/verifikasi',
      '/admin/tagihan',
      '/admin/kas/transaksi',
      '/admin/kepatuhan',
      '/admin/kas/laporan',
      '/admin/kas',
      '/admin/tagihan/tarif',
      '/admin/maintenance',
    ]);
  });

  it('never offers a page the role cannot open', () => {
    const security = paths('koordinator_security');
    expect(security).not.toContain('/admin/tagihan/verifikasi');
    expect(security).toContain('/admin/panic');
    expect(paths('sekretaris')).not.toContain('/admin/kepatuhan');
  });

  it('respects the estate page denies', () => {
    const items = pickQuickAccess(claimsFor('bendahara'), [{ role: 'bendahara', path: '/admin/kas' }]);
    expect(items.map((item) => item.to)).not.toContain('/admin/kas');
    expect(items.map((item) => item.to)).toContain('/admin/kas/transaksi');
  });

  it('never includes the dashboard itself and returns nothing without claims', () => {
    expect(paths('super_admin')).not.toContain('/admin');
    expect(pickQuickAccess(null)).toEqual([]);
  });
});

describe('chart data shaping', () => {
  const trend: ComplianceDashboardData['trend_12m'] = [
    { period: '2026-10-01', billable_units: 100, paid_units: 70, collected_amount: 10_500_000, compliance_percent: 70 },
    { period: '2026-11-01', billable_units: 100, paid_units: 80, collected_amount: 12_000_000, compliance_percent: 80 },
    { period: '2026-12-01', billable_units: 100, paid_units: 88, collected_amount: 13_200_000, compliance_percent: 88.5 },
  ];

  it('labels trend months and coerces numbers', () => {
    const points = complianceTrendPoints(trend);
    expect(points.map((point) => point.label)).toEqual(['Okt 26', 'Nov 26', 'Des 26']);
    expect(points[2]).toMatchObject({ compliance: 88.5, collected: 13_200_000 });
  });

  it('reports the month-on-month change in points', () => {
    expect(complianceDelta(trend)).toBe(8.5);
    expect(complianceDelta(trend.slice(0, 1))).toBeNull();
    expect(complianceDelta([{ ...trend[0]!, billable_units: 0 }, trend[1]!])).toBeNull();
  });

  it('keeps the last six cash months and sums balances', () => {
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      period: `2026-${String(i + 1).padStart(2, '0')}-01`,
      total_in: i * 1000,
      total_out: i * 500,
    }));
    const points = cashFlowPoints(monthly);
    expect(points).toHaveLength(6);
    expect(points[0]?.period).toBe('2026-07-01');
    expect(points.at(-1)).toMatchObject({ totalIn: 11_000, totalOut: 5_500 });
    expect(
      totalCashBalance([
        { cash_account_id: 'a', name: 'Kas', type: 'cash', balance: 1_000_000 },
        { cash_account_id: 'b', name: 'Bank', type: 'bank', balance: 2_500_000 },
      ]),
    ).toBe(3_500_000);
  });

  it('splits this month into paid, pending and unpaid houses', () => {
    const kpi = { paid_units: 80, pending_units: 5, unpaid_units: 15 } as ComplianceDashboardData['kpi'];
    expect(billStatusSegments(kpi)).toEqual([
      { key: 'paid', count: 80 },
      { key: 'pending', count: 5 },
      { key: 'unpaid', count: 15 },
    ]);
  });

  it('ranks blocks by open houses, skips settled blocks and caps at five', () => {
    const block = (code: string, unpaid: number, pending: number) => ({
      block_id: `b-${code}`,
      block_code: code,
      rt_number: 1,
      billable_units: 20,
      paid_units: 20 - unpaid - pending,
      pending_units: pending,
      unpaid_units: unpaid,
      billed_amount: 0,
      collected_amount: 0,
      compliance_percent: 0,
    });
    const rows = topArrearsBlocks([
      block('A', 2, 0),
      block('B', 0, 0),
      block('C', 3, 2),
      block('D', 5, 0),
      block('E', 1, 0),
      block('F', 1, 1),
      block('G', 4, 0),
    ]);
    expect(rows.map((row) => row.block)).toEqual(['C', 'D', 'G', 'A', 'F']);
    expect(rows[0]).toMatchObject({ openUnits: 5, billableUnits: 20 });
  });

  it('lists every age group, defaulting to zero', () => {
    const rows = ageGroupRows({ by_age_group: { '18-59': 30, unknown: 2 } } as never);
    expect(rows.map((row) => row.key)).toEqual(['0-5', '6-17', '18-59', '60+', 'unknown']);
    expect(rows.map((row) => row.count)).toEqual([0, 0, 30, 0, 2]);
  });
});

describe('dates', () => {
  it('uses Asia/Jakarta for the greeting, period and month range', () => {
    expect(greetingKey(new Date('2026-12-14T14:30:00Z'))).toBe('evening');
    // 2026-11-30 20:00 UTC is already 1 December, 03:00 in Jakarta.
    expect(currentPeriod(new Date('2026-11-30T20:00:00Z'))).toBe('2026-12-01');
    expect(currentMonthRange(new Date('2026-02-10T05:00:00Z'))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(greetingKey(new Date('2026-12-14T01:00:00Z'))).toBe('morning');
    expect(greetingKey(new Date('2026-12-14T05:00:00Z'))).toBe('afternoon');
    expect(greetingKey(new Date('2026-12-14T09:00:00Z'))).toBe('lateAfternoon');
  });

  it('describes how long ago something happened in Indonesian', () => {
    const now = new Date('2026-12-14T05:00:00Z');
    expect(relativeTime('2026-12-14T04:00:00Z', now)).toBe('1 jam yang lalu');
    expect(relativeTime('2026-12-13T05:00:00Z', now)).toBe('kemarin');
    expect(relativeTime('2026-12-11T05:00:00Z', now)).toBe('3 hari yang lalu');
  });
});
