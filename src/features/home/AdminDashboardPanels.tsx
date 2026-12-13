import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Banknote,
  CalendarDays,
  CircleAlert,
  Clock,
  Coins,
  Megaphone,
  MessageSquareWarning,
  Pin,
  Plus,
  ScrollText,
  ShieldCheck,
  Siren,
  Ticket,
  TrendingDown,
  TrendingUp,
  UserCheck,
  Wallet,
  Wrench,
  type IconComponent,
} from '@/components/icons';
import { Money } from '@/components/common/Money';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import type { NavItem } from '@/components/layout/navigation';
import { Button } from '@/components/ui/button';
import type { ComplianceDashboardData, ResidentCashSummary } from '@/features/finance/api';
import { formatDate, formatDateTime, formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  complianceDelta,
  openReports,
  openTickets,
  totalCashBalance,
  relativeTime,
  type AdminSummary,
  type KpiId,
} from './adminDashboardModel';
import { AGENDA_FETCH_LIMIT, type AgendaItem } from './adminDashboardApi';

/** The slice of a query result the widgets need. */
export interface Metric<T> {
  data: T | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => unknown;
}

/* ---------- KPI row ---------- */

export interface KpiSources {
  compliance: Metric<ComplianceDashboardData>;
  cash: Metric<ResidentCashSummary>;
  summary: Metric<AdminSummary>;
  households: Metric<number> | undefined;
  drafts: Metric<number> | undefined;
  events: Metric<AgendaItem[]>;
  meetings: Metric<AgendaItem[]>;
}

interface KpiView {
  label: string;
  icon: IconComponent;
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  /** null while the source is loading or failed, so the tile shows a placeholder instead of a wrong zero. */
  value: ReactNode | null;
  hint?: string;
  source: Pick<Metric<unknown>, 'isPending' | 'isError'>;
}

const NO_SOURCE = { isPending: false, isError: false } as const;

function agendaCount(items: AgendaItem[]): string {
  return items.length >= AGENDA_FETCH_LIMIT ? `${AGENDA_FETCH_LIMIT}+` : String(items.length);
}

function buildKpi(id: KpiId, sources: KpiSources, t: TFunction): KpiView | null {
  const { compliance, cash, summary } = sources;
  const kpi = compliance.data?.kpi;
  switch (id) {
    case 'compliance': {
      const delta = compliance.data ? complianceDelta(compliance.data.trend_12m) : null;
      const trend =
        delta === null
          ? ''
          : delta === 0
            ? t('adminHome.kpi.compliance.flat')
            : t(delta > 0 ? 'adminHome.kpi.compliance.up' : 'adminHome.kpi.compliance.down', {
                points: Math.abs(delta),
              });
      return {
        label: t('adminHome.kpi.compliance.label'),
        icon: delta !== null && delta < 0 ? TrendingDown : TrendingUp,
        tone: 'success',
        value: kpi ? `${kpi.compliance_percent}%` : null,
        hint: kpi
          ? [t('adminHome.kpi.compliance.hint', { paid: kpi.paid_units, total: kpi.billable_units }), trend]
              .filter(Boolean)
              .join(' · ')
          : undefined,
        source: compliance,
      };
    }
    case 'collected':
      return {
        label: t('adminHome.kpi.collected.label'),
        icon: Banknote,
        tone: 'success',
        value: kpi ? <Money amount={kpi.collected_amount} /> : null,
        hint: kpi ? t('adminHome.kpi.collected.hint', { target: formatRupiah(kpi.billed_amount) }) : undefined,
        source: compliance,
      };
    case 'arrears':
      return {
        label: t('adminHome.kpi.arrears.label'),
        icon: CircleAlert,
        tone: 'danger',
        value: kpi ? <Money amount={kpi.arrears_amount} /> : null,
        hint: kpi ? t('adminHome.kpi.arrears.hint', { count: kpi.three_month_arrears }) : undefined,
        source: compliance,
      };
    case 'cash':
      return {
        label: t('adminHome.kpi.cash.label'),
        icon: Wallet,
        tone: 'info',
        value: cash.data ? <Money amount={totalCashBalance(cash.data.balances)} /> : null,
        hint: cash.data ? t('adminHome.kpi.cash.hint', { count: cash.data.balances.length }) : undefined,
        source: cash,
      };
    case 'pendingPayments':
      return {
        label: t('adminHome.kpi.pendingPayments.label'),
        icon: Coins,
        tone: 'warning',
        value: kpi ? kpi.pending_payments : null,
        hint: t('adminHome.kpi.pendingPayments.hint'),
        source: compliance,
      };
    case 'pendingHouseholds':
      return {
        label: t('adminHome.kpi.pendingHouseholds.label'),
        icon: UserCheck,
        tone: 'warning',
        value: sources.households?.data ?? null,
        hint: t('adminHome.kpi.pendingHouseholds.hint'),
        source: sources.households ?? NO_SOURCE,
      };
    case 'tickets': {
      const tickets = summary.data?.tickets;
      return {
        label: t('adminHome.kpi.tickets.label'),
        icon: Wrench,
        tone: 'info',
        value: tickets ? openTickets(tickets) : null,
        hint: tickets ? t('adminHome.kpi.tickets.hint', { count: tickets.in_progress }) : undefined,
        source: summary,
      };
    }
    case 'reports': {
      const reports = summary.data?.reports;
      return {
        label: t('adminHome.kpi.reports.label'),
        icon: MessageSquareWarning,
        tone: 'info',
        value: reports ? reports.new : null,
        hint: reports ? t('adminHome.kpi.reports.hint', { count: openReports(reports) - reports.new }) : undefined,
        source: summary,
      };
    }
    case 'panic': {
      const panic = summary.data?.panic;
      return {
        label: t('adminHome.kpi.panic.label'),
        icon: Siren,
        tone: panic && panic.active > 0 ? 'danger' : 'success',
        value: panic ? panic.active : null,
        hint: panic
          ? panic.active > 0
            ? t('adminHome.kpi.panic.hintActive')
            : t('adminHome.kpi.panic.hintNone', { count: panic.acknowledged })
          : undefined,
        source: summary,
      };
    }
    case 'visitors': {
      const visitors = summary.data?.visitors;
      return {
        label: t('adminHome.kpi.visitors.label'),
        icon: Ticket,
        tone: 'neutral',
        value: visitors ? visitors.inside : null,
        hint: visitors ? t('adminHome.kpi.visitors.hint', { count: visitors.overdue }) : undefined,
        source: summary,
      };
    }
    case 'guards': {
      const guards = summary.data?.guards;
      return {
        label: t('adminHome.kpi.guards.label'),
        icon: ShieldCheck,
        tone: 'neutral',
        value: guards ? guards.onDuty : null,
        hint: t('adminHome.kpi.guards.hint'),
        source: summary,
      };
    }
    case 'drafts':
      return {
        label: t('adminHome.kpi.drafts.label'),
        icon: Megaphone,
        tone: 'neutral',
        value: sources.drafts?.data ?? null,
        hint: t('adminHome.kpi.drafts.hint'),
        source: sources.drafts ?? NO_SOURCE,
      };
    case 'events':
      return {
        label: t('adminHome.kpi.events.label'),
        icon: CalendarDays,
        tone: 'neutral',
        value: sources.events.data ? agendaCount(sources.events.data) : null,
        hint: t('adminHome.kpi.events.hint'),
        source: sources.events,
      };
    case 'meetings':
      return {
        label: t('adminHome.kpi.meetings.label'),
        icon: ScrollText,
        tone: 'neutral',
        value: sources.meetings.data ? agendaCount(sources.meetings.data) : null,
        hint: t('adminHome.kpi.meetings.hint'),
        source: sources.meetings,
      };
  }
}

export function KpiRow({ ids, sources }: { ids: KpiId[]; sources: KpiSources }) {
  const { t } = useTranslation();
  return (
    <StatGrid>
      {ids.map((id) => {
        const view = buildKpi(id, sources, t);
        if (!view) return null;
        const loading = view.source.isPending;
        const failed = !loading && (view.source.isError || view.value === null);
        return (
          <StatCard
            key={id}
            className="min-w-0"
            label={view.label}
            icon={view.icon}
            tone={view.tone}
            value={
              loading ? (
                <>
                  <span aria-hidden="true" className="inline-block h-6 w-14 animate-pulse rounded bg-surface-subtle" />
                  <span className="sr-only">{t('common.loading')}</span>
                </>
              ) : failed ? (
                <>
                  <span aria-hidden="true">–</span>
                  <span className="sr-only">{t('adminHome.kpi.unavailable')}</span>
                </>
              ) : (
                view.value
              )
            }
            hint={failed ? t('adminHome.kpi.unavailable') : view.hint}
          />
        );
      })}
    </StatGrid>
  );
}

/* ---------- "Perlu tindakan" queue ---------- */

export interface QueueItem {
  key: 'households' | 'payments' | 'expenses' | 'announcements';
  to: string;
  icon: IconComponent;
  actionable: boolean;
  count: Metric<number>;
}

export function QueuePanel({ items }: { items: QueueItem[] }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="admin-queues" className="space-y-3">
      <h2 id="admin-queues" className="text-lg font-bold text-text">
        {t('adminHome.queues')}
      </h2>
      {items.length === 0 ? (
        <p className="rounded-2xl border border-divider bg-surface p-4 text-sm text-text-muted">
          {t('adminHome.queueNone')}
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const Icon = item.icon;
            const { count } = item;
            return (
              <li
                key={item.key}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-divider bg-surface p-3.5 shadow-sm"
              >
                <span
                  aria-hidden="true"
                  className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-action-soft text-action"
                >
                  <Icon className="size-6" />
                </span>
                <div className="min-w-0 flex-[1_1_9rem]">
                  <h3 className="text-sm font-semibold text-text-muted">{t(`adminHome.${item.key}.title`)}</h3>
                  {count.isPending ? (
                    <p role="status" className="text-sm text-text-muted">
                      {t('common.loading')}
                    </p>
                  ) : count.isError ? (
                    <Button variant="outline" size="sm" onClick={() => void count.refetch()}>
                      {t('common.retry')}
                    </Button>
                  ) : (
                    <p className="num text-3xl leading-tight font-extrabold tracking-tight text-text">{count.data}</p>
                  )}
                </div>
                {item.actionable ? (
                  <Button asChild variant="secondary" size="sm" className="min-h-11">
                    <Link to={item.to}>{t(`adminHome.${item.key}.action`)}</Link>
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ---------- Akses cepat ---------- */

export function QuickAccess({ items }: { items: NavItem[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="admin-quick" className="space-y-3">
      <h2 id="admin-quick" className="text-lg font-bold text-text">
        {t('adminHome.quick')}
      </h2>
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-1 2xl:grid-cols-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.to} className="min-w-0">
              <Link
                to={item.to}
                className="sp-focus group flex min-h-14 items-center gap-3 rounded-2xl border border-divider bg-surface px-3 py-2.5 text-sm font-semibold text-text shadow-sm transition-colors hover:border-action/40 hover:bg-action-soft"
              >
                <span
                  aria-hidden="true"
                  className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-action-soft text-action transition-colors group-hover:bg-surface"
                >
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 break-words">{t(`nav.menu.${item.labelKey}`)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- Pengumuman terbaru ---------- */

export interface AnnouncementSummary {
  id: string;
  title: string;
  category: string;
  is_pinned: boolean;
  published_at: string | null;
  created_at: string;
}

export function LatestAnnouncements({
  query,
  canCreate,
}: {
  query: Metric<AnnouncementSummary[]>;
  canCreate: boolean;
}) {
  const { t } = useTranslation();
  const now = new Date();
  return (
    <DataPanel
      headingId="admin-news"
      title={t('adminHome.news.title')}
      flush
      actions={
        <>
          {canCreate ? (
            <Button asChild size="sm" className="min-h-11">
              <Link to="/admin/pengumuman">
                <Plus className="size-4" aria-hidden="true" />
                {t('adminHome.news.create')}
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm" className="min-h-11">
            <Link to="/admin/pengumuman">{t('adminHome.news.all')}</Link>
          </Button>
        </>
      }
    >
      {query.isPending ? (
        <p role="status" className="p-4 text-sm text-text-muted">
          {t('common.loading')}
        </p>
      ) : query.isError ? (
        <div className="space-y-2 p-4">
          <p className="text-sm text-text-muted">{t('adminHome.news.error')}</p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : query.data?.length ? (
        <ul className="divide-y divide-divider">
          {query.data.map((item) => {
            const published = item.published_at ?? item.created_at;
            return (
              <li key={item.id}>
                <Link
                  to="/admin/pengumuman"
                  className="sp-focus flex min-h-14 flex-col justify-center gap-0.5 px-4 py-3 hover:bg-surface-subtle sm:px-5"
                >
                  <span className="flex items-start gap-2 text-base font-semibold break-words text-text">
                    {item.is_pinned ? (
                      <Pin className="mt-1 size-4 shrink-0 text-action" aria-label={t('adminHome.news.pinned')} />
                    ) : null}
                    {item.title}
                  </span>
                  <span className="text-sm text-text-muted">
                    {t(`enums.announcement_category.${item.category}`, item.category)} · {relativeTime(published, now)} ·{' '}
                    <time dateTime={published}>{formatDate(published)}</time>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-4 text-sm text-text-muted">{t('adminHome.news.empty')}</p>
      )}
    </DataPanel>
  );
}

/* ---------- Agenda ---------- */

export function AgendaPanel({
  items,
  isPending,
  isError,
  onRetry,
  showEvents,
}: {
  items: AgendaItem[];
  isPending: boolean;
  isError: boolean;
  onRetry: () => void;
  showEvents: boolean;
}) {
  const { t } = useTranslation();
  return (
    <DataPanel
      headingId="admin-agenda"
      title={t('adminHome.agenda.title')}
      flush
      actions={
        <>
          <Button asChild variant="ghost" size="sm" className="min-h-11">
            <Link to="/admin/rapat">{t('adminHome.agenda.meetings')}</Link>
          </Button>
          {showEvents ? (
            <Button asChild variant="ghost" size="sm" className="min-h-11">
              <Link to="/admin/kegiatan">{t('adminHome.agenda.events')}</Link>
            </Button>
          ) : null}
        </>
      }
    >
      {isPending ? (
        <p role="status" className="p-4 text-sm text-text-muted">
          {t('common.loading')}
        </p>
      ) : isError ? (
        <div className="space-y-2 p-4">
          <p className="text-sm text-text-muted">{t('adminHome.agenda.error')}</p>
          <Button variant="outline" onClick={onRetry}>
            {t('common.retry')}
          </Button>
        </div>
      ) : items.length ? (
        <ul className="divide-y divide-divider">
          {items.map((item) => (
            <li key={`${item.kind}:${item.id}`}>
              <Link
                to={item.kind === 'meeting' ? '/admin/rapat' : '/admin/kegiatan'}
                className="sp-focus flex min-h-14 items-start gap-3 px-4 py-3 hover:bg-surface-subtle sm:px-5"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl',
                    item.kind === 'meeting' ? 'bg-info-soft text-info-text' : 'bg-action-soft text-action',
                  )}
                >
                  {item.kind === 'meeting' ? <ScrollText className="size-5" /> : <CalendarDays className="size-5" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-base font-semibold break-words text-text">{item.title}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted">
                    <span className="font-semibold">{t(`adminHome.agenda.kind.${item.kind}`)}</span>
                    <span aria-hidden="true">·</span>
                    <Clock className="size-3.5" aria-hidden="true" />
                    <time dateTime={item.startAt}>{formatDateTime(item.startAt)}</time>
                  </span>
                  {item.location ? <span className="block text-sm text-text-muted">{item.location}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-4 text-sm text-text-muted">{t('adminHome.agenda.empty')}</p>
      )}
    </DataPanel>
  );
}
