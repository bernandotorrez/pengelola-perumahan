import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { getDirectoryBusiness } from './api';
import { BusinessDetails } from './BusinessDetails';
import { useBusinessScope, useBusinessUnits } from './queries';

export function BusinessDetailPage({ businessId }: { businessId: string }) {
  const { t } = useTranslation();
  const { estateId, ownerId, queryKey } = useBusinessScope();
  const business = useQuery({
    queryKey: [...queryKey, estateId, ownerId, 'detail', businessId],
    enabled: Boolean(estateId && ownerId),
    queryFn: () => getDirectoryBusiness(estateId, businessId),
  });
  const units = useBusinessUnits();
  const unit = units.data?.[0];
  const message =
    business.data &&
    unit &&
    t('umkm.whatsapp_message', {
      unit: unit.label,
      app: t('app.name'),
      name: business.data.name,
    });

  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <PageHeader
        title={business.data?.name ?? t('umkm.directory')}
        backTo="/umkm"
        actions={
          business.data &&
          message && (
            <Button asChild>
              <a
                href={`https://wa.me/${business.data.whatsapp}?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                {t('umkm.order_whatsapp')}
              </a>
            </Button>
          )
        }
      />
      {business.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : business.isError ? (
        <Alert
          variant="danger"
          title={t('umkm.load_failed')}
          action={
            <Button variant="outline" onClick={() => void business.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : business.data ? (
        <>
          {units.isError && (
            <Alert
              variant="danger"
              title={t('umkm.units_error')}
              action={
                <Button variant="outline" onClick={() => void units.refetch()}>
                  {t('common.retry')}
                </Button>
              }
            />
          )}
          <BusinessDetails business={business.data} orderable />
        </>
      ) : (
        <EmptyState title={t('umkm.not_found')} />
      )}
    </div>
  );
}
