import { formatDistance } from 'date-fns';
import { id as idLocale } from 'date-fns/locale/id';
import { formatInTimeZone } from 'date-fns-tz';
import { getUnitBalance, type BillStatus, type UnitBalanceSummary } from '@/features/billing/api';
import { listEvents, type EventRow } from '@/features/events/api';
import { getResidentCashSummary, type ResidentCashSummary } from '@/features/finance/api';
import { listReports } from '@/features/reports/api';
import { listResidentPolls } from '@/features/voting/api';
import { supabase } from '@/lib/supabase';

const TIME_ZONE = 'Asia/Jakarta';
export const BILL_HISTORY_MONTHS = 12;
export const CASH_HISTORY_MONTHS = 6;
export const WEEK_DAYS = 7;
export const EVENTS_ON_HOME = 3;
export const ANNOUNCEMENTS_ON_HOME = 5;

/* ------------------------------------------------------------------ */
/* Pure data shaping (unit tested)                                     */
/* ------------------------------------------------------------------ */

/** The `yyyy-MM-01` strings of the last `months` months in Jakarta time, oldest first. */
export function monthWindow(now: Date, months: number): string[] {
  const [year = 1970, month = 1] = formatInTimeZone(now, TIME_ZONE, 'yyyy-MM')
    .split('-')
    .map(Number);
  const start = year * 12 + (month - 1) - (months - 1);
  return Array.from({ length: months }, (_, index) => {
    const total = start + index;
    const y = Math.floor(total / 12);
    const m = (total % 12) + 1;
    return `${y}-${String(m).padStart(2, '0')}-01`;
  });
}

/** Last calendar day (`yyyy-MM-dd`) of the month that starts at `monthStart` (`yyyy-MM-01`). */
export function endOfMonth(monthStart: string): string {
  const year = Number(monthStart.slice(0, 4));
  const month = Number(monthStart.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${monthStart.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
}

export type BillBucket = 'paid' | 'pending' | 'unpaid';

/** Paid and waived count as settled, both "being checked" states as pending, cancelled is ignored. */
export function billBucket(status: BillStatus): BillBucket | null {
  switch (status) {
    case 'paid':
    case 'waived':
      return 'paid';
    case 'pending_verification':
    case 'waiver_pending':
      return 'pending';
    case 'unpaid':
      return 'unpaid';
    case 'cancelled':
      return null;
  }
}

export interface BillMonthPoint {
  /** `yyyy-MM-01`. */
  period: string;
  paid: number;
  pending: number;
  unpaid: number;
}

export interface BillForSeries {
  period: string | null;
  due_date: string;
  status: BillStatus;
}

/** One point per month for the last 12 months: how many of the house's bills are in each state. */
export function buildBillSeries(
  bills: readonly BillForSeries[],
  now: Date = new Date(),
  months: number = BILL_HISTORY_MONTHS,
): BillMonthPoint[] {
  const points = new Map<string, BillMonthPoint>(
    monthWindow(now, months).map((period) => [
      period.slice(0, 7),
      { period, paid: 0, pending: 0, unpaid: 0 },
    ]),
  );
  for (const bill of bills) {
    const bucket = billBucket(bill.status);
    if (!bucket) continue;
    const point = points.get((bill.period ?? bill.due_date).slice(0, 7));
    if (point) point[bucket] += 1;
  }
  return [...points.values()];
}

export function totalBillSeries(series: readonly BillMonthPoint[]): Record<BillBucket, number> {
  return series.reduce(
    (sum, point) => ({
      paid: sum.paid + point.paid,
      pending: sum.pending + point.pending,
      unpaid: sum.unpaid + point.unpaid,
    }),
    { paid: 0, pending: 0, unpaid: 0 },
  );
}

export interface CashMonthPoint {
  /** `yyyy-MM-01`. */
  period: string;
  income: number;
  expense: number;
}

/** The last 6 months of estate income and expense; months the RPC did not return count as zero. */
export function buildCashSeries(
  trend: ResidentCashSummary['monthly_trend'],
  now: Date = new Date(),
  months: number = CASH_HISTORY_MONTHS,
): CashMonthPoint[] {
  const byMonth = new Map(trend.map((row) => [row.period.slice(0, 7), row]));
  return monthWindow(now, months).map((period) => {
    const row = byMonth.get(period.slice(0, 7));
    return { period, income: row?.total_in ?? 0, expense: row?.total_out ?? 0 };
  });
}

export interface CashSnapshot {
  series: CashMonthPoint[];
  /** Sum of every active cash account (no payer names, no transactions). */
  balance: number;
  totalIn: number;
  totalOut: number;
}

export function shapeCashSnapshot(summary: ResidentCashSummary, now: Date = new Date()): CashSnapshot {
  const series = buildCashSeries(summary.monthly_trend, now);
  return {
    series,
    balance: summary.balances.reduce((sum, account) => sum + account.balance, 0),
    totalIn: series.reduce((sum, point) => sum + point.income, 0),
    totalOut: series.reduce((sum, point) => sum + point.expense, 0),
  };
}

/** "2 jam yang lalu"; the absolute date is shown next to it so the relative text is never alone. */
export function formatRelative(ts: string | Date, now: Date = new Date()): string {
  const date = typeof ts === 'string' ? new Date(ts) : ts;
  return formatDistance(date, now, { addSuffix: true, locale: idLocale });
}

/* ------------------------------------------------------------------ */
/* Queries (all run under the signed-in user's RLS)                     */
/* ------------------------------------------------------------------ */

export interface BillSnapshot {
  balance: UnitBalanceSummary;
  series: BillMonthPoint[];
  /** Bills of this house whose payment is waiting for the treasurer. */
  verifyingCount: number;
}

export async function getBillSnapshot(
  estateId: string,
  unitId: string,
  now: Date = new Date(),
): Promise<BillSnapshot> {
  const [firstMonth = ''] = monthWindow(now, BILL_HISTORY_MONTHS);
  const [balance, bills] = await Promise.all([
    getUnitBalance(unitId),
    supabase
      .from('bills')
      .select('period, due_date, status')
      .eq('estate_id', estateId)
      .eq('unit_id', unitId)
      .gte('due_date', firstMonth)
      .limit(500),
  ]);
  if (bills.error) throw bills.error;
  const rows = bills.data ?? [];
  return {
    balance,
    series: buildBillSeries(rows, now),
    verifyingCount: rows.filter((bill) => bill.status === 'pending_verification').length,
  };
}

export async function getCashSnapshot(now: Date = new Date()): Promise<CashSnapshot> {
  const months = monthWindow(now, CASH_HISTORY_MONTHS);
  const [from = ''] = months;
  const to = endOfMonth(months.at(-1) ?? from);
  return shapeCashSnapshot(await getResidentCashSummary(from, to), now);
}

export async function listLatestAnnouncements(estateId: string, limit = ANNOUNCEMENTS_ON_HOME) {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, category, is_pinned, published_at, created_at')
    .eq('estate_id', estateId)
    .eq('status', 'published')
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order('is_pinned', { ascending: false })
    .order('published_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data;
}

export type HomeAnnouncement = Awaited<ReturnType<typeof listLatestAnnouncements>>[number];

export type HomeEvent = Pick<
  EventRow,
  'id' | 'title' | 'start_at' | 'location' | 'rsvp_enabled' | 'category'
>;

/** The next few community activities in the coming 7 days. */
export async function listEventsThisWeek(
  estateId: string,
  now: Date = new Date(),
  limit = EVENTS_ON_HOME,
): Promise<HomeEvent[]> {
  const rows = await listEvents(estateId, {
    from: now.toISOString(),
    before: new Date(now.getTime() + WEEK_DAYS * 24 * 60 * 60 * 1000).toISOString(),
    activeOnly: true,
    limit,
  });
  return rows.map(({ id, title, start_at, location, rsvp_enabled, category }) => ({
    id,
    title,
    start_at,
    location,
    rsvp_enabled,
    category,
  }));
}

export interface OpenPollForHouse {
  id: string;
  title: string;
  closes_at: string;
}

/** An open poll this house may still vote in, or null (already voted, not eligible, none open). */
export async function getOpenPollForMyHouse(
  estateId: string,
  now: Date = new Date(),
): Promise<OpenPollForHouse | null> {
  const polls = await listResidentPolls(estateId);
  const open = polls
    .filter((poll) => poll.status === 'open' && new Date(poll.closes_at) > now)
    .slice(0, 3);
  const checks = await Promise.all(
    open.map(async (poll) => {
      const { data, error } = await supabase.rpc('my_vote_status', { p_poll_id: poll.id });
      if (error) throw error;
      return data.at(0)?.can_vote ? poll : null;
    }),
  );
  const poll = checks.find((item) => item !== null);
  return poll ? { id: poll.id, title: poll.title, closes_at: poll.closes_at } : null;
}

/** How many of my own reports are still being handled (new or in progress). */
export async function countMyActiveReports(): Promise<number> {
  const { rows } = await listReports('mine', null);
  return rows.filter((report) => report.status === 'new' || report.status === 'in_progress').length;
}
