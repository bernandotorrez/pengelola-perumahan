import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { getPublicVisitorPass } from './api';
import { VisitorQr } from './VisitorQr';

export function PublicVisitorPassPage({ token }: { token: string }) {
  const { t } = useTranslation();
  const pass = useQuery({
    queryKey: ['public-visitor-pass', token],
    queryFn: ({ signal }) => getPublicVisitorPass(token, signal),
    gcTime: 0,
    retry: false,
    refetchInterval: (query) => query.state.data?.status === 'active' ? 30_000 : false,
  });
  const card = pass.data;
  const active = card?.status === 'active';
  const status = card?.status;

  return (
    <main id="main" className="mx-auto max-w-md space-y-4 px-4 py-8">
      <PageHeader title={t('visitors.card')} subtitle={active ? card.estate_name : undefined} />
      {pass.isPending ? <Skeleton className="h-72 w-full" /> : null}
      {pass.isError ? (
        <Alert variant="danger" action={
          <Button variant="outline" onClick={() => void pass.refetch()}>{t('visitors.retry')}</Button>
        }>
          {t('visitors.public_error')}
        </Alert>
      ) : null}
      {active ? (
        <Card>
          <CardContent className="space-y-4 pt-6 text-center">
            <VisitorQr url={new URL(window.location.pathname, window.location.origin).href} download />
            <h2 className="break-words text-xl font-bold">{card.visitor_name}</h2>
            <p className="font-semibold">{t('visitors.block', { block: card.block_code })}</p>
            <p className="text-sm text-text-muted">
              {t('visitors.window', { from: formatDateTime(card.valid_from), until: formatDateTime(card.valid_until) })}
            </p>
            <p className="text-sm text-text-muted">{t('visitors.show_qr')}</p>
          </CardContent>
        </Card>
      ) : null}
      {status && status !== 'active' ? <Alert variant="warning">{t(`visitors.public_status.${status}`)}</Alert> : null}
    </main>
  );
}
