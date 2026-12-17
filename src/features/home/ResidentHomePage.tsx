import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  CircleAlert,
  Clock,
  Receipt,
  ShieldCheck,
  Wallet,
  MessageSquareWarning,
} from '@/components/icons';
import { formatInTimeZone } from 'date-fns-tz';
import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { filterNav, hasBoardWorkspace, RESIDENT_NAV } from '@/components/layout/navigation';
import { useAuth } from '@/features/auth/useAuth';
import { MyMeetingActions } from '@/features/meetings/MyMeetingActions';
import { formatDate, formatPeriod, formatRupiah } from '@/lib/format';
import { getCurrentIpl, getHomeIdentity, getOnDutySecurity, getOpenLevyBills } from './api';
import { ResidentAgenda } from './ResidentAgenda';
import { ResidentAnnouncementsWidget } from './ResidentAnnouncementsWidget';
import { ResidentQuickAccess } from './ResidentQuickAccess';
import {
  countMyActiveReports,
  getBillSnapshot,
  getCashSnapshot,
  listLatestAnnouncements,
} from './residentDashboardApi';
import { SecurityPostContact } from './SecurityPostContact';

// recharts only loads when the charts are about to render.
const BillHistoryChart = lazy(() =>
  import('./ResidentDashboardCharts').then((module) => ({ default: module.BillHistoryChart })),
);
const CashFlowChart = lazy(() =>
  import('./ResidentDashboardCharts').then((module) => ({ default: module.CashFlowChart })),
);

function ChartPlaceholder() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="space-y-3 rounded-2xl border border-divider bg-surface p-4 shadow-sm"
    >
      <span className="sr-only">{t('residentHome.charts.loading')}</span>
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-60 w-full rounded-xl" />
    </div>
  );
}

/** Loading, error (with retry) and ready states around one lazy chart. */
function ChartSlot({
  isLoading,
  isError,
  onRetry,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (isLoading) return <ChartPlaceholder />;
  if (isError) {
    return (
      <Alert
        variant="danger"
        title={t('residentHome.charts.error')}
        action={
          <Button variant="outline" className="min-h-11" onClick={onRetry}>
            {t('residentHome.charts.retry')}
          </Button>
        }
      />
    );
  }
  return <Suspense fallback={<ChartPlaceholder />}>{children}</Suspense>;
}

export function ResidentHomePage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const unitIds = claims?.occupied_unit_ids.length
    ? claims.occupied_unit_ids
    : (claims?.owned_unit_ids ?? []);
  const now = new Date();
  const period = formatInTimeZone(now, 'Asia/Jakarta', 'yyyy-MM-01');
  const hour = Number(formatInTimeZone(now, 'Asia/Jakarta', 'H'));
  const greeting =
    hour < 11 ? 'morning' : hour < 15 ? 'afternoon' : hour < 18 ? 'lateAfternoon' : 'evening';

  // Same rule as the sidebar: a widget only appears (and only queries) when its page is reachable,
  // so owner-only and household-less accounts never trigger an RLS "forbidden".
  const reachable = new Set(
    filterNav(RESIDENT_NAV, 'warga', claims).flatMap((group) => group.items.map((item) => item.to)),
  );

  const identity = useQuery({
    queryKey: ['home', 'identity', estateId, userId, unitIds],
    enabled: Boolean(estateId && userId),
    queryFn: () => getHomeIdentity(estateId, userId, unitIds),
  });
  const unit = identity.data?.unit;
  const unitId = unit?.id ?? '';
  const currentIpl = useQuery({
    queryKey: ['home', 'ipl', estateId, userId, unitId, period],
    enabled: Boolean(estateId && unitId),
    queryFn: () => getCurrentIpl(estateId, unitId, period),
  });
  const showBills = Boolean(unitId) && reachable.has('/tagihan');
  const openLevies = useQuery({
    queryKey: ['home', 'levies', estateId, userId, unitId],
    enabled: Boolean(estateId && showBills),
    queryFn: () => getOpenLevyBills(estateId, unitId),
  });
  const snapshot = useQuery({
    queryKey: ['home', 'bill-snapshot', estateId, userId, unitId, period],
    enabled: Boolean(estateId && showBills),
    queryFn: () => getBillSnapshot(estateId, unitId),
  });
  const showCash = reachable.has('/kas');
  const cash = useQuery({
    queryKey: ['home', 'cash-snapshot', estateId, userId, period],
    enabled: Boolean(estateId && userId && showCash),
    queryFn: () => getCashSnapshot(),
  });
  const showReports = reachable.has('/lapor');
  const reports = useQuery({
    queryKey: ['home', 'active-reports', estateId, userId],
    enabled: Boolean(estateId && userId && showReports),
    queryFn: countMyActiveReports,
  });
  const news = useQuery({
    queryKey: ['home', 'announcements', estateId, userId, 'latest'],
    enabled: Boolean(estateId && userId),
    queryFn: () => listLatestAnnouncements(estateId),
  });
  const onDuty = useQuery({
    queryKey: ['home', 'security-on-duty', estateId, userId],
    enabled: Boolean(estateId && userId),
    queryFn: getOnDutySecurity,
    refetchInterval: 60_000,
  });
  const bill = currentIpl.data;
  const balance = snapshot.data?.balance;
  const verifyingCount = snapshot.data?.verifyingCount ?? 0;
  const showSummary = showBills;
  const showCharts = showBills || showCash;
  // Board members usually do not live in a household of this estate: explain it instead of an empty bill card.
  const staffWithoutHome =
    !identity.isLoading && !identity.isError && !unitId && hasBoardWorkspace(claims?.roles ?? []);

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          identity.data
            ? t(`home.greeting.${greeting}`, { name: identity.data.name })
            : t('nav.home')
        }
        subtitle={
          unit?.rts
            ? t('home.address', { unit: unit.label, rt: String(unit.rts.number).padStart(2, '0') })
            : unit?.label
        }
      />
      <MyMeetingActions />
      {staffWithoutHome ? (
        <Card className="sp-hero overflow-hidden border-0 p-5 shadow-lg sm:p-6">
          <CardHeader>
            <CardTitle className="text-base font-semibold text-inherit">
              {t('residentHome.staff.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="sp-hero-muted">{t('residentHome.staff.body')}</p>
            <Button
              asChild
              size="lg"
              className="w-full [--button-bg:#ffffff] [--button-bg-hover:#e8f5f1] [--button-bg-pressed:#cceae0] [--button-fg:#064c3e] sm:w-auto"
            >
              <Link to="/admin">{t('residentHome.staff.open')}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="sp-hero overflow-hidden border-0 p-5 shadow-lg sm:p-6">
          <CardHeader>
            <CardTitle className="text-base font-semibold text-inherit">
              {t('home.ipl', { period: formatPeriod(bill?.period ?? period) })}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {identity.isLoading || currentIpl.isLoading ? (
              <p role="status">{t('common.loading')}</p>
            ) : identity.isError || currentIpl.isError ? (
              <Button
                variant="outline"
                onClick={() => void (identity.isError ? identity.refetch() : currentIpl.refetch())}
              >
                {t('home.billingRetry')}
              </Button>
            ) : bill ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="num text-4xl leading-tight font-extrabold tracking-tight">
                    <Money amount={bill.amount} />
                  </p>
                  <StatusBadge domain="bill" value={bill.status} />
                </div>
                {bill.status === 'unpaid' && bill.is_advance ? (
                  <p className="text-sm font-semibold">{t('home.advanceNote')}</p>
                ) : bill.status === 'unpaid' && bill.period && bill.period > period ? (
                  <p className="text-sm font-semibold">
                    {t('home.openedAhead', { period: formatPeriod(bill.period) })}
                  </p>
                ) : null}
                <p className="sp-hero-muted text-sm">
                  {t('home.due', { date: formatDate(bill.due_date) })}
                </p>
                <Button
                  asChild
                  size="lg"
                  className="w-full [--button-bg:#ffffff] [--button-bg-hover:#e8f5f1] [--button-bg-pressed:#cceae0] [--button-fg:#064c3e] sm:w-auto"
                >
                  <Link to={bill.status === 'unpaid' ? '/tagihan/bayar' : '/tagihan'}>
                    {t(bill.status === 'unpaid' ? 'home.pay' : 'home.seeBills')}
                  </Link>
                </Button>
              </>
            ) : (
              <p className="sp-hero-muted">{t(unitId ? 'home.noCurrentBill' : 'home.noHome')}</p>
            )}
            {balance ? (
              <ul aria-label={t('residentHome.chipsLabel')} className="flex flex-wrap gap-2 pt-1">
                {[
                  {
                    key: 'unpaid',
                    Icon: CircleAlert,
                    text: balance.unpaid_count
                      ? t('residentHome.chipUnpaid', { count: balance.unpaid_count })
                      : t('residentHome.chipUnpaidNone'),
                  },
                  ...(verifyingCount
                    ? [
                        {
                          key: 'verifying',
                          Icon: Clock,
                          text: t('residentHome.chipVerifying', { count: verifyingCount }),
                        },
                      ]
                    : []),
                  {
                    key: 'deposit',
                    Icon: Wallet,
                    text: t('residentHome.chipDeposit', {
                      amount: formatRupiah(balance.credit_balance),
                    }),
                  },
                ].map(({ key, Icon, text }) => (
                  <li
                    key={key}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-semibold text-[#064c3e]"
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="num">{text}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      )}

      {!staffWithoutHome && openLevies.data && openLevies.data.length > 0 ? (
        <section aria-labelledby="home-levies" className="space-y-3">
          <h2 id="home-levies" className="sr-only">
            {t('home.levy.title')}
          </h2>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t('home.levy.title')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {openLevies.data.map((levy) => (
                <div
                  key={levy.id}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-divider pb-3 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-text">{levy.description}</p>
                    <p className="text-sm text-text-muted">{t('home.levy.opened')}</p>
                    <p className="text-sm text-text-muted">
                      {t('home.due', { date: formatDate(levy.due_date) })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="num text-lg font-bold text-text">
                      <Money amount={levy.amount} />
                    </span>
                    <Button asChild size="sm">
                      <Link
                        to="/tagihan/bayar"
                        aria-label={t('home.levy.payNamed', { name: levy.description })}
                      >
                        {t('home.levy.pay')}
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      ) : null}

      {showSummary ? (
        <section aria-labelledby="home-summary" className="space-y-3">
          <h2 id="home-summary" className="text-lg font-bold">
            {t('residentHome.summary.title')}
          </h2>
          {snapshot.isLoading ? (
            <div role="status">
              <span className="sr-only">{t('common.loading')}</span>
              <StatGrid>
                {Array.from({ length: showReports ? 4 : 3 }, (_, index) => (
                  <Skeleton key={index} className="h-24 rounded-2xl" />
                ))}
              </StatGrid>
            </div>
          ) : snapshot.isError || !balance ? (
            <Alert
              variant="danger"
              title={t('residentHome.summary.error')}
              action={
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => void snapshot.refetch()}
                >
                  {t('residentHome.summary.retry')}
                </Button>
              }
            />
          ) : (
            <StatGrid>
              <StatCard
                label={t('residentHome.summary.unpaid')}
                value={<Money amount={balance.unpaid_total} />}
                hint={
                  balance.unpaid_count
                    ? t('residentHome.summary.unpaidHint', { count: balance.unpaid_count })
                    : t('residentHome.summary.unpaidNone')
                }
                icon={Receipt}
                tone={balance.unpaid_count ? 'danger' : 'success'}
              />
              <StatCard
                label={t('residentHome.summary.verifying')}
                value={verifyingCount}
                hint={
                  balance.pending_total
                    ? t('residentHome.summary.verifyingHint', {
                        amount: formatRupiah(balance.pending_total),
                      })
                    : t('residentHome.summary.verifyingNone')
                }
                icon={Clock}
                tone="warning"
              />
              <StatCard
                label={t('residentHome.summary.deposit')}
                value={<Money amount={balance.credit_balance} />}
                icon={Wallet}
                tone="info"
              />
              {showReports && !reports.isError ? (
                <StatCard
                  label={t('residentHome.summary.reports')}
                  value={reports.isLoading ? '…' : (reports.data ?? 0)}
                  hint={
                    reports.data
                      ? t('residentHome.summary.reportsHint')
                      : t('residentHome.summary.reportsNone')
                  }
                  icon={MessageSquareWarning}
                  tone="neutral"
                />
              ) : null}
            </StatGrid>
          )}
        </section>
      ) : null}

      <ResidentQuickAccess claims={claims} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className={showCharts ? 'min-w-0 lg:col-start-2 lg:row-start-1' : 'min-w-0'}>
          <ResidentAnnouncementsWidget
            items={news.data}
            isLoading={news.isLoading}
            isError={news.isError}
            onRetry={() => void news.refetch()}
          />
        </div>

        {showCharts ? (
          <section
            aria-labelledby="home-charts"
            className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1"
          >
            <h2 id="home-charts" className="text-lg font-bold">
              {t('residentHome.charts.title')}
            </h2>
            {showBills ? (
              <ChartSlot
                isLoading={snapshot.isLoading}
                isError={snapshot.isError}
                onRetry={() => void snapshot.refetch()}
              >
                {snapshot.data ? <BillHistoryChart series={snapshot.data.series} /> : null}
              </ChartSlot>
            ) : null}
            {showCash ? (
              <ChartSlot
                isLoading={cash.isLoading}
                isError={cash.isError}
                onRetry={() => void cash.refetch()}
              >
                {cash.data ? <CashFlowChart snapshot={cash.data} /> : null}
              </ChartSlot>
            ) : null}
          </section>
        ) : null}

        <div
          className={
            showCharts ? 'min-w-0 space-y-6 lg:col-start-2 lg:row-start-2' : 'min-w-0 space-y-6'
          }
        >
          <ResidentAgenda
            estateId={estateId}
            userId={userId}
            showEvents={reachable.has('/kegiatan')}
            showPoll={Boolean(unitId) && reachable.has('/voting')}
          />

          <section aria-labelledby="home-security" className="space-y-3">
            <h2 id="home-security" className="flex items-center gap-2 text-lg font-bold">
              <ShieldCheck className="size-5 shrink-0 text-action" aria-hidden="true" />
              {t('residentEmergency.onDuty')}
            </h2>
            {onDuty.isLoading ? (
              <p role="status">{t('common.loading')}</p>
            ) : onDuty.isError ? (
              <p className="text-sm text-text-muted">{t('residentEmergency.onDutyUnavailable')}</p>
            ) : onDuty.data?.length ? (
              <ul className="space-y-1">
                {onDuty.data.map((officer, index) => (
                  <li
                    className="break-words"
                    key={`${officer.full_name}:${officer.start_at}:${index}`}
                  >
                    {officer.post_name
                      ? t('residentEmergency.officerAtPost', {
                          name: officer.full_name,
                          post: officer.post_name,
                        })
                      : officer.full_name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-muted">{t('residentEmergency.noneOnDuty')}</p>
            )}
            <SecurityPostContact />
            <Alert variant="info">{t('residentEmergency.androidBanner')}</Alert>
          </section>
        </div>
      </div>
    </div>
  );
}
