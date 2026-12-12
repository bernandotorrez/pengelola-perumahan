import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  CalendarDays,
  Camera,
  CircleAlert,
  Package,
  Pin,
  ShieldCheck,
  Store,
  Ticket,
  Vote,
  Wallet,
} from '@/components/icons';
import { formatInTimeZone } from 'date-fns-tz';
import { useTranslation } from 'react-i18next';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { MyMeetingActions } from '@/features/meetings/MyMeetingActions';
import { formatDate, formatDateTime, formatPeriod } from '@/lib/format';
import { getCurrentIpl, getHomeIdentity, getOnDutySecurity, getRecentAnnouncements } from './api';
import { SecurityPostContact } from './SecurityPostContact';

const shortcuts = [
  { to: '/tamu', label: 'guest', Icon: Ticket },
  { to: '/lapor', label: 'report', Icon: CircleAlert },
  { to: '/aset', label: 'borrow', Icon: Package },
  { to: '/voting', label: 'vote', Icon: Vote },
  { to: '/cctv', label: 'cctv', Icon: Camera },
  { to: '/umkm', label: 'business', Icon: Store },
  { to: '/kegiatan', label: 'events', Icon: CalendarDays },
  { to: '/kas', label: 'cash', Icon: Wallet },
] as const;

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
  const news = useQuery({
    queryKey: ['home', 'announcements', estateId, userId],
    enabled: Boolean(estateId && userId),
    queryFn: () => getRecentAnnouncements(estateId),
  });
  const onDuty = useQuery({
    queryKey: ['home', 'security-on-duty', estateId, userId],
    enabled: Boolean(estateId && userId),
    queryFn: getOnDutySecurity,
    refetchInterval: 60_000,
  });
  const bill = currentIpl.data;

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
      <Card className="sp-hero overflow-hidden border-0 p-5 shadow-lg sm:p-6">
        <CardHeader>
          <CardTitle className="text-base font-semibold text-inherit">
            {t('home.ipl', { period: formatPeriod(period) })}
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
        </CardContent>
      </Card>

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
              <li className="break-words" key={`${officer.full_name}:${officer.start_at}:${index}`}>
                {officer.post_name
                  ? t('residentEmergency.officerAtPost', { name: officer.full_name, post: officer.post_name })
                  : officer.full_name}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-text-muted">{t('residentEmergency.noneOnDuty')}</p>}
        <SecurityPostContact />
        <Alert variant="info">{t('residentEmergency.androidBanner')}</Alert>
      </section>

      <section aria-labelledby="home-shortcuts" className="space-y-3">
        <h2 id="home-shortcuts" className="text-lg font-bold">
          {t('home.shortcuts')}
        </h2>
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {shortcuts.map(({ to, label, Icon }) => (
            <li key={to} className="min-w-0">
              <Link
                to={to}
                className="sp-focus group flex min-h-[88px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-divider bg-surface px-0.5 py-3 text-center text-xs font-semibold break-words shadow-sm transition-colors hover:border-action/40 hover:bg-action-soft"
              >
                <span className="flex size-10 items-center justify-center rounded-full bg-action-soft text-action transition-colors group-hover:bg-surface">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                {t(`home.shortcut.${label}`)}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="home-news" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="home-news" className="text-lg font-bold">
            {t('home.latest')}
          </h2>
          <Button asChild variant="ghost">
            <Link to="/info">{t('home.allNews')}</Link>
          </Button>
        </div>
        {news.isLoading ? (
          <p role="status">{t('common.loading')}</p>
        ) : news.isError ? (
          <Button variant="outline" onClick={() => void news.refetch()}>
            {t('home.newsRetry')}
          </Button>
        ) : news.data?.length ? (
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm">
            {news.data.map((item) => (
              <li key={item.id}>
                <Link
                  to="/info/$id"
                  params={{ id: item.id }}
                  className="sp-focus block px-4 py-3.5 hover:bg-surface-subtle"
                >
                  <span className="flex items-start gap-2 font-semibold">
                    {item.is_pinned && (
                      <Pin className="size-4 shrink-0 text-action" aria-label={t('home.pinned')} />
                    )}
                    {item.title}
                  </span>
                  <span className="text-sm text-text-muted">
                    {t(`enums.announcement_category.${item.category}`)} ·{' '}
                    {formatDateTime(item.published_at ?? item.created_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-text-muted">{t('home.noNews')}</p>
        )}
      </section>
    </div>
  );
}
