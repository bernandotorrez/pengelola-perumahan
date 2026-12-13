import { id as idLocale } from 'date-fns/locale/id';
import { formatInTimeZone } from 'date-fns-tz';
import {
  ADMIN_NAV,
  filterNav,
  type NavItem,
  type PageDeny,
} from '@/components/layout/navigation';
import type { AppClaims, AppRole } from '@/features/auth/types';
import type { ComplianceDashboardData, ResidentCashSummary } from '@/features/finance/api';
import type { PopulationStatsPayload } from '@/features/residents/PopulationStatsPage';
import { hasAnyRole, hasRole } from '@/lib/permissions';

/* ------------------------------------------------------------------------------------------------
 * Who may see what. Every flag mirrors the read rule of the RPC / RLS policy behind the widget, so a
 * role never triggers a call that would answer "forbidden". The database still enforces everything.
 * ---------------------------------------------------------------------------------------------- */

export interface DashboardAccess {
  /** `get_compliance_dashboard`: bendahara, ketua_rw, super_admin and ketua_rt (RT scoped by the RPC). */
  compliance: boolean;
  /** `get_cash_summary` for the board roles that manage or review money. */
  cash: boolean;
  /** `get_population_stats` is open to every board role (RT scoped for ketua_rt). */
  population: boolean;
  /** Section `reports` of `get_admin_dashboard_summary`. */
  reports: boolean;
  /** Section `tickets` of `get_admin_dashboard_summary`. */
  tickets: boolean;
  /** Section `panic`. */
  panic: boolean;
  /** Section `visitors`. */
  visitors: boolean;
  /** Section `guards`. */
  guards: boolean;
  /** Upcoming community activities (`/admin/kegiatan`). */
  events: boolean;
  /** Upcoming board meetings (`/admin/rapat`). */
  meetings: boolean;
  /** Same role set as the announcements page: may create announcements. */
  canManageNews: boolean;
  /** Recent audit activity (`list_audit_logs`): super_admin and ketua_rw. */
  activity: boolean;
  /** Estate administration panels (job health, security alerts, accounts): super_admin only. */
  system: boolean;
  /** Queue cards (unchanged rules from the previous dashboard). */
  queueHouseholds: boolean;
  queuePayments: boolean;
  queueExpenses: boolean;
  queueAnnouncements: boolean;
  /** Who can act on a queue item, not only see its count. */
  canVerifyHouseholds: boolean;
  canVerifyPayments: boolean;
  canApproveExpenses: boolean;
  /** Households queue for a role that sees the whole estate (otherwise it is limited to `rt_scopes`). */
  estateHouseholds: boolean;
  /** True when the numbers are limited to the user's RT (ketua_rt without an estate-wide finance role). */
  rtScoped: boolean;
}

const FINANCE_ROLES: readonly AppRole[] = ['bendahara', 'ketua_rw', 'super_admin'];
const NEWS_ROLES: readonly AppRole[] = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'sekretaris',
  'koordinator_security',
];

export function getDashboardAccess(claims: AppClaims | null | undefined): DashboardAccess {
  const estateHouseholds = hasAnyRole(claims, ['super_admin', 'ketua_rw', 'sekretaris']);
  const isRt = hasRole(claims, 'ketua_rt');
  const scopes = claims?.rt_scopes ?? [];
  const canManageNews = hasAnyRole(claims, NEWS_ROLES);
  return {
    compliance: hasAnyRole(claims, [...FINANCE_ROLES, 'ketua_rt']),
    cash: hasAnyRole(claims, [...FINANCE_ROLES, 'sekretaris']),
    population: hasAnyRole(claims, [...NEWS_ROLES, 'bendahara']),
    reports: hasAnyRole(claims, NEWS_ROLES),
    tickets: hasAnyRole(claims, ['super_admin', 'ketua_rw', 'ketua_rt', 'bendahara', 'sekretaris']),
    panic: hasAnyRole(claims, ['super_admin', 'ketua_rw', 'ketua_rt', 'koordinator_security']),
    visitors: hasAnyRole(claims, ['super_admin', 'ketua_rw', 'koordinator_security']),
    guards: hasAnyRole(claims, ['super_admin', 'ketua_rw', 'koordinator_security']),
    events: hasAnyRole(claims, ['super_admin', 'ketua_rw', 'ketua_rt', 'sekretaris']),
    meetings: hasAnyRole(claims, [...NEWS_ROLES, 'bendahara']),
    canManageNews,
    queueHouseholds: estateHouseholds || (isRt && scopes.length > 0),
    queuePayments: hasAnyRole(claims, FINANCE_ROLES),
    queueExpenses: hasAnyRole(claims, ['super_admin', 'ketua_rw']),
    queueAnnouncements: canManageNews,
    canVerifyHouseholds: hasAnyRole(claims, ['super_admin', 'ketua_rt']),
    canVerifyPayments: hasAnyRole(claims, ['super_admin', 'bendahara']),
    canApproveExpenses: hasAnyRole(claims, ['super_admin', 'ketua_rw']),
    estateHouseholds,
    activity: hasAnyRole(claims, ['super_admin', 'ketua_rw']),
    system: hasRole(claims, 'super_admin'),
    rtScoped: isRt && !hasAnyRole(claims, [...FINANCE_ROLES, 'sekretaris']),
  };
}

/* ------------------------------------------------------------------------------------------------
 * KPI selection
 * ---------------------------------------------------------------------------------------------- */

export type KpiId =
  | 'compliance'
  | 'collected'
  | 'arrears'
  | 'cash'
  | 'pendingPayments'
  | 'pendingHouseholds'
  | 'tickets'
  | 'reports'
  | 'panic'
  | 'visitors'
  | 'guards'
  | 'drafts'
  | 'events'
  | 'meetings';

export const KPI_LIMIT = 8;

/** Fixed KPI priority per role; a user with several roles gets the lists merged in `ROLE_RANK` order. */
const KPI_BY_ROLE: Record<string, readonly KpiId[]> = {
  super_admin: [
    'panic',
    'compliance',
    'collected',
    'arrears',
    'cash',
    'pendingPayments',
    'pendingHouseholds',
    'reports',
    'tickets',
    'visitors',
    'guards',
  ],
  ketua_rw: [
    'panic',
    'compliance',
    'collected',
    'arrears',
    'cash',
    'pendingPayments',
    'pendingHouseholds',
    'reports',
    'tickets',
  ],
  ketua_rt: ['panic', 'compliance', 'collected', 'arrears', 'pendingPayments', 'pendingHouseholds', 'reports'],
  bendahara: ['compliance', 'collected', 'arrears', 'cash', 'pendingPayments', 'tickets'],
  sekretaris: ['reports', 'drafts', 'events', 'meetings', 'pendingHouseholds', 'tickets'],
  koordinator_security: ['panic', 'visitors', 'guards', 'reports', 'drafts'],
};

const ROLE_RANK: readonly AppRole[] = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
];

/** The KPI tiles for these roles, limited to the ones whose data source the user may read. */
export function selectKpis(
  roles: readonly AppRole[],
  available: ReadonlySet<KpiId>,
  limit = KPI_LIMIT,
): KpiId[] {
  const picked: KpiId[] = [];
  for (const role of ROLE_RANK) {
    if (!roles.includes(role)) continue;
    for (const id of KPI_BY_ROLE[role] ?? []) {
      if (available.has(id) && !picked.includes(id)) picked.push(id);
    }
  }
  return picked.slice(0, limit);
}

/** KPIs the user may see, before any data has loaded. */
export function availableKpis(access: DashboardAccess): Set<KpiId> {
  const ids: KpiId[] = [];
  if (access.compliance) ids.push('compliance', 'collected', 'arrears', 'pendingPayments');
  if (access.cash) ids.push('cash');
  if (access.queueHouseholds) ids.push('pendingHouseholds');
  if (access.tickets) ids.push('tickets');
  if (access.reports) ids.push('reports');
  if (access.panic) ids.push('panic');
  if (access.visitors) ids.push('visitors');
  if (access.guards) ids.push('guards');
  if (access.queueAnnouncements) ids.push('drafts');
  if (access.events) ids.push('events');
  if (access.meetings) ids.push('meetings');
  return new Set(ids);
}

/* ------------------------------------------------------------------------------------------------
 * Charts
 * ---------------------------------------------------------------------------------------------- */

export type ChartId =
  | 'complianceTrend'
  | 'cashFlow'
  | 'billStatus'
  | 'topArrears'
  | 'populationRt'
  | 'populationAge'
  | 'reportStatus'
  | 'ticketStatus';

/** Chart cards for this user, in display order. A chart the role may not read is not rendered at all. */
export function selectCharts(access: DashboardAccess): ChartId[] {
  const charts: ChartId[] = [];
  if (access.compliance) charts.push('complianceTrend');
  if (access.cash) charts.push('cashFlow');
  if (access.compliance) charts.push('billStatus', 'topArrears');
  if (access.population) charts.push('populationRt', 'populationAge');
  if (access.reports) charts.push('reportStatus');
  if (access.tickets) charts.push('ticketStatus');
  return charts;
}

export interface TrendPoint {
  period: string;
  label: string;
  compliance: number;
  collected: number;
}

const shortMonth = (period: string) =>
  formatInTimeZone(new Date(`${period.slice(0, 10)}T12:00:00Z`), 'Asia/Jakarta', 'MMM yy', {
    locale: idLocale,
  });

export function complianceTrendPoints(trend: ComplianceDashboardData['trend_12m']): TrendPoint[] {
  return trend.map((row) => ({
    period: row.period,
    label: shortMonth(row.period),
    compliance: Number(row.compliance_percent),
    collected: Number(row.collected_amount),
  }));
}

export interface CashPoint {
  period: string;
  label: string;
  totalIn: number;
  totalOut: number;
}

/** The last `months` entries of the cash summary's monthly trend (oldest first). */
export function cashFlowPoints(trend: ResidentCashSummary['monthly_trend'], months = 6): CashPoint[] {
  return trend.slice(-months).map((row) => ({
    period: row.period,
    label: shortMonth(row.period),
    totalIn: Number(row.total_in),
    totalOut: Number(row.total_out),
  }));
}

/** Points gained (positive) or lost since the previous month, or null when there is nothing to compare with. */
export function complianceDelta(trend: ComplianceDashboardData['trend_12m']): number | null {
  const current = trend.at(-1);
  const previous = trend.at(-2);
  if (!current || !previous || previous.billable_units === 0) return null;
  return Math.round((Number(current.compliance_percent) - Number(previous.compliance_percent)) * 10) / 10;
}

export function totalCashBalance(balances: ResidentCashSummary['balances']): number {
  return balances.reduce((sum, account) => sum + Number(account.balance), 0);
}

export type BillSegmentKey = 'paid' | 'pending' | 'unpaid';

export interface BillSegment {
  key: BillSegmentKey;
  count: number;
}

export function billStatusSegments(kpi: ComplianceDashboardData['kpi']): BillSegment[] {
  return [
    { key: 'paid', count: kpi.paid_units },
    { key: 'pending', count: kpi.pending_units },
    { key: 'unpaid', count: kpi.unpaid_units },
  ];
}

export interface ArrearsBlockRow {
  blockId: string;
  block: string;
  rt: number;
  /** Houses in the block whose IPL for the month is unpaid or still awaiting verification. */
  openUnits: number;
  billableUnits: number;
}

/** Blocks with the most houses that have not settled this month's IPL (ties by block code). */
export function topArrearsBlocks(perBlock: ComplianceDashboardData['per_block'], limit = 5): ArrearsBlockRow[] {
  return perBlock
    .map((row) => ({
      blockId: row.block_id,
      block: row.block_code,
      rt: row.rt_number,
      openUnits: row.unpaid_units + row.pending_units,
      billableUnits: row.billable_units,
    }))
    .filter((row) => row.openUnits > 0)
    .sort((a, b) => b.openUnits - a.openUnits || a.block.localeCompare(b.block, 'id'))
    .slice(0, limit);
}

export interface PopulationRtRow {
  rt: number;
  name: string;
  units: number;
  residents: number;
}

export function populationRtRows(stats: PopulationStatsPayload): PopulationRtRow[] {
  return [...stats.by_rt]
    .sort((a, b) => a.rt_number - b.rt_number)
    .map((row) => ({
      rt: row.rt_number,
      name: row.rt_name,
      units: row.units_count,
      residents: row.active_residents_count,
    }));
}

export const AGE_GROUP_KEYS = ['0-5', '6-17', '18-59', '60+', 'unknown'] as const;
export type AgeGroupKey = (typeof AGE_GROUP_KEYS)[number];

export function ageGroupRows(stats: PopulationStatsPayload): Array<{ key: AgeGroupKey; count: number }> {
  return AGE_GROUP_KEYS.map((key) => ({ key, count: stats.by_age_group[key] ?? 0 }));
}

export const REPORT_STATUSES = ['new', 'in_progress', 'resolved', 'rejected'] as const;
export const TICKET_STATUSES = ['open', 'scheduled', 'in_progress', 'done', 'cancelled'] as const;

/* ------------------------------------------------------------------------------------------------
 * `get_admin_dashboard_summary` payload
 * ---------------------------------------------------------------------------------------------- */

export type ReportCounts = Record<(typeof REPORT_STATUSES)[number], number>;
export type TicketCounts = Record<(typeof TICKET_STATUSES)[number], number>;

export interface AdminSummary {
  reports: ReportCounts | null;
  tickets: TicketCounts | null;
  panic: { active: number; acknowledged: number } | null;
  visitors: { inside: number; overdue: number } | null;
  guards: { onDuty: number } | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toCount = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

function countsFor<K extends string>(value: unknown, keys: readonly K[]): Record<K, number> | null {
  if (!isRecord(value)) return null;
  return Object.fromEntries(keys.map((key) => [key, toCount(value[key])])) as Record<K, number>;
}

/** Defensive parse of the RPC's jsonb; a section the role may not read arrives as null and stays null. */
export function parseAdminSummary(raw: unknown): AdminSummary {
  const source = isRecord(raw) ? raw : {};
  const panic = countsFor(source.panic, ['active', 'acknowledged'] as const);
  const visitors = countsFor(source.visitors, ['inside', 'overdue'] as const);
  const guards = countsFor(source.guards, ['on_duty'] as const);
  return {
    reports: countsFor(source.reports, REPORT_STATUSES),
    tickets: countsFor(source.tickets, TICKET_STATUSES),
    panic,
    visitors,
    guards: guards ? { onDuty: guards.on_duty } : null,
  };
}

export const openReports = (reports: ReportCounts): number => reports.new + reports.in_progress;
export const openTickets = (tickets: TicketCounts): number =>
  tickets.open + tickets.scheduled + tickets.in_progress;

/* ------------------------------------------------------------------------------------------------
 * Quick access
 * ---------------------------------------------------------------------------------------------- */

const QUICK_ACCESS_BY_ROLE: Record<string, readonly string[]> = {
  super_admin: [
    '/admin/tagihan/verifikasi',
    '/admin/kepatuhan',
    '/admin/warga/verifikasi',
    '/admin/kas/transaksi',
    '/admin/pengumuman',
    '/admin/laporan',
    '/admin/warga',
    '/admin/panic',
  ],
  ketua_rw: [
    '/admin/tagihan/verifikasi',
    '/admin/kas/transaksi',
    '/admin/kepatuhan',
    '/admin/warga/verifikasi',
    '/admin/pengumuman',
    '/admin/laporan',
    '/admin/panic',
    '/admin/rapat',
  ],
  ketua_rt: [
    '/admin/warga/verifikasi',
    '/admin/tagihan',
    '/admin/kepatuhan',
    '/admin/laporan',
    '/admin/pengumuman',
    '/admin/panic',
    '/admin/tamu',
    '/admin/kegiatan',
  ],
  bendahara: [
    '/admin/tagihan/verifikasi',
    '/admin/tagihan',
    '/admin/kas/transaksi',
    '/admin/kepatuhan',
    '/admin/kas/laporan',
    '/admin/kas',
    '/admin/tagihan/tarif',
    '/admin/maintenance',
  ],
  sekretaris: [
    '/admin/pengumuman',
    '/admin/laporan',
    '/admin/kegiatan',
    '/admin/rapat',
    '/admin/warga',
    '/admin/dokumen',
    '/admin/voting',
    '/admin/maintenance',
  ],
  koordinator_security: [
    '/admin/panic',
    '/admin/security/jadwal',
    '/admin/tamu',
    '/admin/cctv',
    '/admin/laporan',
    '/admin/pengumuman',
    '/admin/statistik',
    '/admin/rapat',
  ],
};

export const QUICK_ACCESS_LIMIT = 8;

/**
 * Up to eight pages for this account: the fixed priority list of each held role (merged in
 * `ROLE_RANK` order), limited to what the sidebar would show (role access plus the estate's page denies).
 */
export function pickQuickAccess(
  claims: AppClaims | null | undefined,
  denies: readonly PageDeny[] = [],
  limit = QUICK_ACCESS_LIMIT,
): NavItem[] {
  if (!claims) return [];
  const visible = new Map<string, NavItem>();
  for (const group of filterNav(ADMIN_NAV, 'admin', claims, denies)) {
    for (const item of group.items) visible.set(item.to, item);
  }
  const picked: NavItem[] = [];
  for (const role of ROLE_RANK) {
    if (!claims.roles.includes(role)) continue;
    for (const path of QUICK_ACCESS_BY_ROLE[role] ?? []) {
      const item = visible.get(path);
      if (item && !picked.includes(item)) picked.push(item);
    }
  }
  return picked.slice(0, limit);
}

/* ------------------------------------------------------------------------------------------------
 * Dates
 * ---------------------------------------------------------------------------------------------- */

export type GreetingKey = 'morning' | 'afternoon' | 'lateAfternoon' | 'evening';

export function greetingKey(now: Date): GreetingKey {
  const hour = Number(formatInTimeZone(now, 'Asia/Jakarta', 'H'));
  return hour < 11 ? 'morning' : hour < 15 ? 'afternoon' : hour < 18 ? 'lateAfternoon' : 'evening';
}

/** "Senin, 14 Desember 2026" in Asia/Jakarta. */
export function formatLongDate(now: Date): string {
  return formatInTimeZone(now, 'Asia/Jakarta', 'EEEE, d MMMM yyyy', { locale: idLocale });
}

/** First day of the current month in Asia/Jakarta, as an ISO date (the period the compliance RPC expects). */
export function currentPeriod(now: Date): string {
  return formatInTimeZone(now, 'Asia/Jakarta', 'yyyy-MM-01');
}

export function currentMonthRange(now: Date): { from: string; to: string } {
  const month = formatInTimeZone(now, 'Asia/Jakarta', 'yyyy-MM');
  const year = Number(month.slice(0, 4));
  const lastDay = new Date(Date.UTC(year, Number(month.slice(5)), 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` };
}

const relativeFormat = new Intl.RelativeTimeFormat('id-ID', { numeric: 'auto' });

/** "kemarin", "3 hari lalu", "2 jam lalu"; the absolute date is always shown next to it. */
export function relativeTime(value: string | Date, now: Date = new Date()): string {
  const diffSeconds = Math.round((new Date(value).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diffSeconds);
  if (abs < 60) return relativeFormat.format(0, 'second');
  if (abs < 3600) return relativeFormat.format(Math.round(diffSeconds / 60), 'minute');
  if (abs < 86_400) return relativeFormat.format(Math.round(diffSeconds / 3600), 'hour');
  if (abs < 86_400 * 30) return relativeFormat.format(Math.round(diffSeconds / 86_400), 'day');
  if (abs < 86_400 * 365) return relativeFormat.format(Math.round(diffSeconds / (86_400 * 30)), 'month');
  return relativeFormat.format(Math.round(diffSeconds / (86_400 * 365)), 'year');
}

const compactRupiahFormat = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** "Rp 1,2 jt" for chart axes. */
export const formatCompactRupiah = (amount: number): string => compactRupiahFormat.format(amount);
