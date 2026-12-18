import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { VisitorCardAccess } from './VisitorCardAccess';
import { cancelVisitorPass, getVisitorPass } from './api';

export function VisitorPassDetailPage({ passId }: { passId: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const estateId = claims?.estate_id ?? '';
  const viewerId = session?.user.id;
  const queryKey = ['visitor-pass', estateId, viewerId, passId];
  const pass = useQuery({
    queryKey,
    queryFn: () => getVisitorPass(estateId, passId),
    enabled: Boolean(estateId && viewerId),
  });
  const cancel = useMutation({
    mutationFn: () => cancelVisitorPass(passId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ['visitor-passes', estateId, viewerId] }),
      ]);
      setConfirmOpen(false);
    },
  });
  const card = pass.data;
  const status = card?.status === 'active' && new Date(card.valid_until) <= new Date()
    ? 'expired' : card?.status;

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('visitors.detail')} backTo="/tamu" />
      {pass.isPending && estateId ? <Skeleton className="h-36 w-full" /> : null}
      {pass.isError || !estateId ? (
        <Alert variant="danger">
          {pass.isError ? t(toAppError(pass.error).messageKey) : t('errors.not_found')}
        </Alert>
      ) : null}
      {card && status ? (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <h2 className="break-words text-xl font-bold">{card.visitor_name}</h2>
            {status === 'active' && card.host_id === viewerId && !pass.isError ? (
              <VisitorCardAccess key={card.id} passId={card.id} estateId={estateId} hostId={card.host_id} />
            ) : null}
            <dl className="space-y-2">
              <div><dt className="text-sm text-text-muted">{t('visitors.type')}</dt><dd>{t(`visitors.types.${card.visitor_type}`)}</dd></div>
              <div><dt className="text-sm text-text-muted">{t('visitors.status_label')}</dt><dd>{t(`visitors.status.${status}`)}</dd></div>
              <div><dt className="text-sm text-text-muted">{t('visitors.from')}</dt><dd>{formatDateTime(card.valid_from)}</dd></div>
              <div><dt className="text-sm text-text-muted">{t('visitors.until')}</dt><dd>{formatDateTime(card.valid_until)}</dd></div>
              {card.visitor_phone ? <div><dt className="text-sm text-text-muted">{t('visitors.phone')}</dt><dd>{card.visitor_phone}</dd></div> : null}
              {card.vehicle_plate ? <div><dt className="text-sm text-text-muted">{t('visitors.plate')}</dt><dd>{card.vehicle_plate}</dd></div> : null}
              {card.purpose ? <div><dt className="text-sm text-text-muted">{t('visitors.purpose')}</dt><dd className="break-words">{card.purpose}</dd></div> : null}
            </dl>
            {status === 'active' ? (
              <Button variant="outline" onClick={() => { cancel.reset(); setConfirmOpen(true); }}>
                {t('visitors.cancel')}
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('visitors.cancel')}</DialogTitle>
            <DialogDescription>{t('visitors.cancel_description')}</DialogDescription>
          </DialogHeader>
          {cancel.isError ? <Alert variant="danger">{t(toAppError(cancel.error).messageKey)}</Alert> : null}
          <DialogFooter>
            <Button variant="outline" disabled={cancel.isPending} onClick={() => setConfirmOpen(false)}>
              {t('visitors.keep_card')}
            </Button>
            <Button variant="destructive" loading={cancel.isPending} onClick={() => cancel.mutate()}>
              {t('visitors.cancel_confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
