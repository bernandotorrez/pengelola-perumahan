import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Megaphone, UserCheck, Wallet, type IconComponent } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { getComplianceDashboard, getResidentCashSummary } from '@/features/finance/api';
import { MyMeetingActions } from '@/features/meetings/MyMeetingActions';
import { useCachedPageAccessDenies } from '@/features/rbac/usePageAccessDenies';
import { supabase } from '@/lib/supabase';
import {
  AGENDA_SHOW,
  getAdminDashboardSummary,
  getAdminIdentity,
  getDashboardPopulation,
  getLatestAnnouncements,
  getUpcomingAgenda,
  mergeAgenda,
} from './adminDashboardApi';
import {
  availableKpis,
  currentMonthRange,
  currentPeriod,
  formatLongDate,
  getDashboardAccess,
  greetingKey,
  pickQuickAccess,
  selectCharts,
  selectKpis,
} from './adminDashboardModel';
import {
  AgendaPanel,
  KpiRow,
  LatestAnnouncements,
  QueuePanel,
  QuickAccess,
  type QueueItem,
} from './AdminDashboardPanels';
import { AdminSystemSection } from './AdminSystemSection';

// recharts is large: the chart cards live in their own chunk so the first paint does not wait for it.
const AdminDashboardCharts = lazy(() => import('./AdminDashboardCharts'));

const QUEUE_ICONS: Record<QueueItem['key'], IconComponent> = {
  households: UserCheck,
  payments: Wallet,
  expenses: Coins,
  announcements: Megaphone,
};

const STALE_MS = 60_000;

function ChartsFallback() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4 xl:grid-cols-2" role="status">
      <span className="sr-only">{t('common.loading')}</span>
      <Skeleton className="h-72 w-full rounded-2xl xl:col-span-2" />
      <Skeleton className="h-64 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

export function AdminHomePage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const userId = session?.user.id ?? '';
  const estateId = claims?.estate_id ?? '';
  const scopes = claims?.rt_scopes ?? [];
  const access = getDashboardAccess(claims);
  const denies = useCachedPageAccessDenies(estateId);
  const now = useMemo(() => new Date(), []);
  const period = currentPeriod(now);
  const cashRange = currentMonthRange(now);
  const ready = Boolean(estateId && userId);
  // Keeps cached numbers from leaking across sessions, role changes and MFA upgrades.
  const scope = [userId, claims?.claims_version, claims?.aal] as const;

  /* ---- action queues: same rules and queries as before ---- */
  const queues = [
    {
      key: 'households',
      to: '/admin/warga/verifikasi',
      visible: access.queueHouseholds,
      actionable: access.canVerifyHouseholds,
      query: () => {
        const query = supabase
          .from('households')
          .select('id', { head: true, count: 'exact' })
          .eq('estate_id', estateId)
          .eq('status', 'pending_verification');
        return access.estateHouseholds ? query : query.in('rt_id', scopes);
      },
    },
    {
      key: 'payments',
      to: '/admin/tagihan/verifikasi',
      visible: access.queuePayments,
      actionable: access.canVerifyPayments,
      query: () =>
        supabase
          .from('payments')
          .select('id', { head: true, count: 'exact' })
          .eq('estate_id', estateId)
          .eq('status', 'pending'),
    },
    {
      key: 'expenses',
      to: '/admin/kas/transaksi',
      visible: access.queueExpenses,
      actionable: access.canApproveExpenses,
      query: () =>
        supabase
          .from('cash_transactions')
          .select('id', { head: true, count: 'exact' })
          .eq('estate_id', estateId)
          .eq('status', 'pending_approval'),
    },
    {
      key: 'announcements',
      to: '/admin/pengumuman',
      visible: access.queueAnnouncements,
      actionable: access.queueAnnouncements,
      query: () =>
        supabase
          .from('announcements')
          .select('id', { head: true, count: 'exact' })
          .eq('estate_id', estateId)
          .eq('status', 'draft')
          .eq('author_id', userId),
    },
  ] as const;
  const allowedQueues = queues.filter((queue) => queue.visible);
  const queueResults = useQueries({
    queries: allowedQueues.map((queue) => ({
      queryKey: ['admin-home', estateId, userId, scopes, queue.key],
      enabled: ready,
      staleTime: 0,
      refetchOnMount: 'always' as const,
      queryFn: async () => {
        const { count, error } = await queue.query();
        if (error) throw error;
        return count ?? 0;
      },
    })),
  });
  const queueItems: QueueItem[] = allowedQueues.map((queue, index) => ({
    key: queue.key,
    to: queue.to,
    icon: QUEUE_ICONS[queue.key],
    actionable: queue.actionable,
    count: queueResults[index] as QueueItem['count'],
  }));
  const queueByKey = (key: QueueItem['key']) => queueItems.find((item) => item.key === key)?.count;

  /* ---- analytics data: parallel, cached for a minute ---- */
  const identity = useQuery({
    queryKey: ['admin-home', 'identity', estateId, userId],
    enabled: ready,
    staleTime: 5 * STALE_MS,
    queryFn: () => getAdminIdentity(estateId, userId),
  });
  const compliance = useQuery({
    queryKey: ['admin-home', 'compliance', estateId, ...scope, period],
    enabled: ready && access.compliance,
    staleTime: STALE_MS,
    queryFn: () => getComplianceDashboard(period),
  });
  const cash = useQuery({
    queryKey: ['admin-home', 'cash', estateId, ...scope, cashRange.from, cashRange.to],
    enabled: ready && access.cash,
    staleTime: STALE_MS,
    queryFn: () => getResidentCashSummary(cashRange.from, cashRange.to),
  });
  const population = useQuery({
    queryKey: ['admin-home', 'population', estateId, ...scope],
    enabled: ready && access.population,
    staleTime: STALE_MS,
    queryFn: getDashboardPopulation,
  });
  const summary = useQuery({
    queryKey: ['admin-home', 'summary', estateId, ...scope],
    enabled: ready,
    staleTime: STALE_MS,
    queryFn: getAdminDashboardSummary,
  });
  const news = useQuery({
    queryKey: ['admin-home', 'announcements', estateId, userId],
    enabled: ready,
    staleTime: STALE_MS,
    queryFn: () => getLatestAnnouncements(estateId),
  });
  const events = useQuery({
    queryKey: ['admin-home', 'agenda', 'event', estateId, ...scope],
    enabled: ready && access.events,
    staleTime: STALE_MS,
    queryFn: () => getUpcomingAgenda(estateId, 'event'),
  });
  const meetings = useQuery({
    queryKey: ['admin-home', 'agenda', 'meeting', estateId, ...scope],
    enabled: ready && access.meetings,
    staleTime: STALE_MS,
    queryFn: () => getUpcomingAgenda(estateId, 'meeting'),
  });

  /* ---- which widgets this account gets ---- */
  const kpiPool = availableKpis(access);
  const sections = summary.data;
  if (sections) {
    if (!sections.tickets) kpiPool.delete('tickets');
    if (!sections.reports) kpiPool.delete('reports');
    if (!sections.panic) kpiPool.delete('panic');
    if (!sections.visitors) kpiPool.delete('visitors');
    if (!sections.guards) kpiPool.delete('guards');
  }
  const kpiIds = selectKpis(claims?.roles ?? [], kpiPool);
  const chartIds = selectCharts(access);
  const quickItems = pickQuickAccess(claims, denies);
  const agenda = mergeAgenda(access.events ? events.data : undefined, access.meetings ? meetings.data : undefined).slice(
    0,
    AGENDA_SHOW,
  );

  const greeting = identity.data
    ? t(`adminHome.greeting.${greetingKey(now)}`, { name: identity.data.name })
    : null;
  const subtitle = [greeting, formatLongDate(now), identity.data?.estateName].filter(Boolean).join(' · ');

  return (
    <div className="space-y-6">
      <PageHeader title={t('adminHome.title')} subtitle={subtitle} />
      <MyMeetingActions />
      {access.rtScoped ? <Alert variant="info">{t('adminHome.scopeRt')}</Alert> : null}

      {kpiIds.length > 0 ? (
        <section aria-labelledby="admin-kpi" className="space-y-3">
          <h2 id="admin-kpi" className="sr-only">
            {t('adminHome.kpiHeading')}
          </h2>
          <KpiRow
            ids={kpiIds}
            sources={{
              compliance,
              cash,
              summary,
              households: queueByKey('households'),
              drafts: queueByKey('announcements'),
              events,
              meetings,
            }}
          />
        </section>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-12 xl:items-start">
        <div className="min-w-0 space-y-6 xl:col-span-4 xl:col-start-9 xl:row-start-1">
          <QueuePanel items={queueItems} />
          <QuickAccess items={quickItems} />
          {access.compliance ? (
            <Card className="sp-hero flex-row flex-wrap items-center justify-between gap-4 border-0 p-5 shadow-lg">
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-xl text-inherit">{t('adminHome.compliance')}</CardTitle>
                <p className="sp-hero-muted text-sm">{t('adminHome.complianceLead')}</p>
              </div>
              <Button
                asChild
                size="lg"
                className="[--button-bg:#ffffff] [--button-bg-hover:#e8f5f1] [--button-bg-pressed:#cceae0] [--button-fg:#064c3e]"
              >
                <Link to="/admin/kepatuhan">{t('adminHome.seeCompliance')}</Link>
              </Button>
            </Card>
          ) : null}
        </div>

        {chartIds.length > 0 ? (
          <section
            aria-labelledby="admin-charts"
            className="min-w-0 space-y-3 xl:col-span-8 xl:col-start-1 xl:row-span-2 xl:row-start-1"
          >
            <h2 id="admin-charts" className="sr-only">
              {t('adminHome.chartsHeading')}
            </h2>
            <Suspense fallback={<ChartsFallback />}>
              <AdminDashboardCharts
                charts={chartIds}
                compliance={compliance}
                cash={cash}
                population={population}
                summary={summary}
              />
            </Suspense>
          </section>
        ) : null}

        <div className="min-w-0 space-y-6 xl:col-span-4 xl:col-start-9 xl:row-start-2">
          <LatestAnnouncements query={news} canCreate={access.canManageNews} />
          <AgendaPanel
            items={agenda}
            isPending={(access.events && events.isPending) || (access.meetings && meetings.isPending)}
            isError={(access.events && events.isError) || (access.meetings && meetings.isError)}
            onRetry={() => {
              if (events.isError) void events.refetch();
              if (meetings.isError) void meetings.refetch();
            }}
            showEvents={access.events}
          />
        </div>
      </div>

      {access.activity || access.system ? (
        <AdminSystemSection estateId={estateId} access={access} denies={denies} />
      ) : null}
    </div>
  );
}
