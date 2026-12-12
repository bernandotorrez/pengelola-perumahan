import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { listReports, type ReportFilters, type ReportScope } from './api';

export function ReportListPage() {
  const { t } = useTranslation();
  const [scope, setScope] = useState<'mine' | 'nearby'>('mine');

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('reports.title')}
        actions={
          <Button asChild>
            <Link to="/lapor/baru">{t('reports.create')}</Link>
          </Button>
        }
      />
      <Tabs
        value={scope}
        onValueChange={(value) => setScope(value === 'nearby' ? 'nearby' : 'mine')}
      >
        <TabsList aria-label={t('reports.title')}>
          <TabsTrigger value="mine">{t('reports.mine')}</TabsTrigger>
          <TabsTrigger value="nearby">{t('reports.nearby')}</TabsTrigger>
        </TabsList>
        <TabsContent value="mine">
          <ReportList scope="mine" />
        </TabsContent>
        <TabsContent value="nearby">
          <ReportList scope="nearby" />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export function ReportList({ scope, filters }: { scope: ReportScope; filters?: ReportFilters }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const query = useInfiniteQuery({
    queryKey: ['reports', claims?.estate_id, session?.user.id, scope, filters],
    queryFn: ({ pageParam }) => listReports(scope, pageParam, filters),
    initialPageParam: null as Parameters<typeof listReports>[1],
    getNextPageParam: (page) => page.next,
    enabled: Boolean(claims?.estate_id && session?.user.id),
  });
  const reports = query.data?.pages.flatMap((page) => page.rows) ?? [];

  return (
    <div className="space-y-3">
      {query.isPending && <p role="status">{t('common.loading')}</p>}
      {query.error && <Alert variant="danger">{t(toAppError(query.error).messageKey)}</Alert>}
      {query.isSuccess && !reports.length && <p>{t(`reports.empty.${scope}`)}</p>}
      {reports.length > 0 ? (
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm">
          {reports.map((report) => (
            <li key={report.id} className="space-y-2 px-4 py-4 hover:bg-surface-subtle sm:px-5">
              <h2 className="break-words font-semibold">
                <Link
                  className="sp-focus inline-flex min-h-11 items-center text-action underline-offset-4 hover:underline"
                  to={scope === 'staff' ? '/admin/laporan/$id' : '/lapor/$id'}
                  params={{ id: report.id }}
                >
                  {report.title}
                </Link>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge domain="report" value={report.status} />
                <p className="text-sm text-text-muted">
                  {t(`reports.categories.${report.category}`)} · {formatDateTime(report.created_at)}
                </p>
                {scope === 'staff' && report.rt_name && (
                  <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-text-muted">
                    {report.rt_name}
                  </span>
                )}
              </div>
              <p className="line-clamp-2 break-words text-sm text-text-muted">{report.description}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {query.hasNextPage && (
        <Button
          variant="outline"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('reports.load_more')}
        </Button>
      )}
    </div>
  );
}
