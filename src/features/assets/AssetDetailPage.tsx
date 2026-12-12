import { useQuery } from '@tanstack/react-query';
import { Package } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { AssetCalendar } from './AssetCalendar';
import { AssetLoanForm } from './AssetLoanForm';
import { AssetFacts, AssetPhotos } from './AssetPresentation';
import { getAsset } from './api';
import { listLoanDisplayNames, loadAssetTimezone } from './loan-api';

export function AssetDetailPage({ assetId }: { assetId: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const asset = useQuery({
    queryKey: ['assets', estateId, 'detail', assetId, session?.user.id, claims?.claims_version],
    queryFn: () => getAsset(estateId, assetId),
    enabled: Boolean(estateId),
  });

  const timezone = useQuery({
    queryKey: ['assets', estateId, 'timezone'],
    queryFn: () => loadAssetTimezone(estateId),
    enabled: Boolean(estateId && asset.data),
  });
  const picId = asset.data?.pic_user_id;
  const contact = useQuery({
    queryKey: ['assets', estateId, 'contact', picId, session?.user.id, claims?.claims_version],
    queryFn: () => listLoanDisplayNames(picId ? [picId] : []),
    enabled: Boolean(picId),
  });
  const picName = contact.data?.[0]?.full_name;

  return (
    <div className="space-y-4">
      <PageHeader title={asset.data?.name ?? t('assets.detail')} subtitle={asset.data?.category ?? undefined} backTo="/aset" />
      {asset.isPending && <p role="status">{t('common.loading')}</p>}
      {asset.isError && (
        <Alert variant="danger" title={t('assets.load_error')} action={
          <Button variant="outline" onClick={() => void asset.refetch()}>{t('common.retry')}</Button>
        } />
      )}
      {asset.isSuccess && (asset.data ? (
        <>
          <Card className="max-w-3xl space-y-4 break-words">
            <AssetPhotos paths={asset.data.photo_paths} name={asset.data.name} />
            <CardTitle>{t('assets.details_and_rules')}</CardTitle>
            {asset.data.description && <p className="whitespace-pre-wrap text-text-muted">{asset.data.description}</p>}
            <AssetFacts asset={asset.data} />
            {picName && <p className="text-sm">{t('assets.pic_name', { name: picName })}</p>}
          </Card>
          {timezone.isPending && <p role="status">{t('common.loading')}</p>}
          {timezone.isError && (
            <Alert variant="danger" title={t('assets.availability_error')} action={
              <Button variant="outline" onClick={() => void timezone.refetch()}>{t('common.retry')}</Button>
            } />
          )}
          {timezone.isSuccess && (
            <>
              <AssetCalendar key={`calendar-${asset.data.id}`} assetId={asset.data.id} timezone={timezone.data} />
              {asset.data.is_borrowable && Boolean(claims?.occupied_unit_ids.length) && (
                <AssetLoanForm key={`request-${asset.data.id}`} asset={asset.data} timezone={timezone.data} />
              )}
            </>
          )}
        </>
      ) : (
        <EmptyState title={t('assets.not_found')} icon={<Package aria-hidden="true" />} />
      ))}
    </div>
  );
}
