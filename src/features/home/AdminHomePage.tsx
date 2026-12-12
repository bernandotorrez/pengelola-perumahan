import { useQueries } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChartColumn, Coins, Megaphone, UserCheck, Wallet, type IconComponent } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { MyMeetingActions } from '@/features/meetings/MyMeetingActions';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';

const QUEUE_ICONS: Record<string, IconComponent> = {
  households: UserCheck,
  payments: Wallet,
  expenses: Coins,
  announcements: Megaphone,
};

export function AdminHomePage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const userId = session?.user.id ?? '';
  const estateId = claims?.estate_id ?? '';
  const scopes = claims?.rt_scopes ?? [];
  const estateHouseholds = hasAnyRole(claims, ['super_admin', 'ketua_rw', 'sekretaris']);
  const canVerifyHouseholds = hasAnyRole(claims, ['super_admin', 'ketua_rt']);
  const canVerifyPayments = hasAnyRole(claims, ['super_admin', 'bendahara']);
  const canApproveExpenses = hasAnyRole(claims, ['super_admin', 'ketua_rw']);
  const canManageNews = hasAnyRole(claims, [
    'super_admin',
    'ketua_rw',
    'ketua_rt',
    'sekretaris',
    'koordinator_security',
  ]);
  const queues = [
    {
      key: 'households',
      to: '/admin/warga/verifikasi',
      visible: estateHouseholds || (hasRole(claims, 'ketua_rt') && scopes.length > 0),
      actionable: canVerifyHouseholds,
      query: () => {
        const query = supabase
          .from('households')
          .select('id', { head: true, count: 'exact' })
          .eq('estate_id', estateId)
          .eq('status', 'pending_verification');
        return estateHouseholds ? query : query.in('rt_id', scopes);
      },
    },
    {
      key: 'payments',
      to: '/admin/tagihan/verifikasi',
      visible: hasAnyRole(claims, ['super_admin', 'bendahara', 'ketua_rw']),
      actionable: canVerifyPayments,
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
      visible: canApproveExpenses,
      actionable: canApproveExpenses,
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
      visible: canManageNews,
      actionable: canManageNews,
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
  const results = useQueries({
    queries: allowedQueues.map((queue) => ({
      queryKey: ['admin-home', estateId, userId, scopes, queue.key],
      enabled: Boolean(estateId && userId),
      staleTime: 0,
      refetchOnMount: 'always',
      queryFn: async () => {
        const { count, error } = await queue.query();
        if (error) throw error;
        return count ?? 0;
      },
    })),
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t('adminHome.title')} />
      <MyMeetingActions />
      <section aria-labelledby="admin-queues" className="space-y-3">
        <h2 id="admin-queues" className="text-lg font-semibold">
          {t('adminHome.queues')}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {allowedQueues.map((queue, index) => {
            const result = results[index];
            const QueueIcon = QUEUE_ICONS[queue.key] ?? ChartColumn;
            return (
              <Card key={queue.key} className="gap-0">
                <CardHeader className="mb-4 items-center">
                  <h3 className="text-base font-semibold text-text-muted">
                    {t(`adminHome.${queue.key}.title`)}
                  </h3>
                  <span
                    aria-hidden="true"
                    className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-action-soft text-action"
                  >
                    <QueueIcon className="size-6" />
                  </span>
                </CardHeader>
                <CardContent className="space-y-4">
                  {result?.isPending ? (
                    <p role="status">{t('common.loading')}</p>
                  ) : result?.isError ? (
                    <Button variant="outline" onClick={() => void result.refetch()}>
                      {t('common.retry')}
                    </Button>
                  ) : (
                    <p className="num text-4xl leading-none font-extrabold tracking-tight">{result?.data}</p>
                  )}
                  {queue.actionable && (
                    <Button asChild variant="secondary" size="sm">
                      <Link to={queue.to}>{t(`adminHome.${queue.key}.action`)}</Link>
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
      {hasAnyRole(claims, ['bendahara', 'ketua_rt', 'ketua_rw', 'super_admin']) && (
        <Card className="sp-hero flex-row flex-wrap items-center justify-between gap-4 border-0 p-6 shadow-lg">
          <div className="space-y-1">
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
      )}
    </div>
  );
}
