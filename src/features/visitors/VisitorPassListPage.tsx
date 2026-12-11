import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { formatDateTime } from '@/lib/format';
import { listVisitorPasses } from './api';
import { VisitorRequestsPanel } from './VisitorRequestsPanel';
import { VisitorHistory } from './VisitorHistory';

export function VisitorPassListPage({ requestId }: { requestId?: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const viewerId = session?.user.id;
  const canCreate = Boolean(claims?.occupied_unit_ids.length);

  const passes = useInfiniteQuery({
    queryKey: ['visitor-passes', estateId, viewerId],
    queryFn: ({ pageParam }) => listVisitorPasses(estateId, pageParam),
    initialPageParam: null as Parameters<typeof listVisitorPasses>[1],
    getNextPageParam: (page) => page.nextCursor,
    enabled: Boolean(estateId && viewerId),
  });
  const cards = passes.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('visitors.title')} actions={
        canCreate ? <Button asChild><Link to="/tamu/baru">{t('visitors.new')}</Link></Button> : undefined
      } />
      <VisitorRequestsPanel viewer="resident" requestId={requestId} />
      {passes.isPending && estateId ? <Skeleton className="h-32 w-full" /> : null}
      {passes.isError ? (
        <Alert variant="danger" action={
          <Button variant="outline" onClick={() => void passes.refetch()}>{t('visitors.retry')}</Button>
        }>
          {t('visitors.load_error')}
        </Alert>
      ) : null}
      {!passes.isError && (!estateId || (passes.isSuccess && cards.length === 0)) ? (
        <Alert>{t('visitors.empty')}</Alert>
      ) : null}
      <ul className="space-y-3">
        {cards.map((card) => {
          const status = card.status === 'active' && new Date(card.valid_until) <= new Date()
            ? 'expired' : card.status;

          return (
            <li key={card.id}>
              <Card>
                <CardContent className="space-y-2 pt-5">
                  <h2 className="break-words text-lg font-semibold">{card.visitor_name}</h2>
                  <p className="text-sm text-text-muted">
                    {t(`visitors.types.${card.visitor_type}`)} · {t(`visitors.status.${status}`)}
                  </p>
                  <p className="text-sm">
                    {t('visitors.window', { from: formatDateTime(card.valid_from), until: formatDateTime(card.valid_until) })}
                  </p>
                  <Button asChild variant="outline">
                    <Link aria-label={t('visitors.detail_for', { name: card.visitor_name })} to="/tamu/$id" params={{ id: card.id }}>
                      {t('visitors.detail')}
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
      {passes.hasNextPage ? (
        <Button variant="outline" loading={passes.isFetchingNextPage} onClick={() => void passes.fetchNextPage()}>
          {t('visitors.load_more')}
        </Button>
      ) : null}
      <VisitorHistory resident />
    </section>
  );
}
