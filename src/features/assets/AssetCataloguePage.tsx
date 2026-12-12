import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Package } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { formatRupiah } from '@/lib/format';
import { AssetPhotos } from './AssetPresentation';
import { listAssets } from './api';

export function AssetCataloguePage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const assets = useQuery({
    queryKey: ['assets', estateId, 'catalogue', session?.user.id, claims?.claims_version],
    queryFn: () => listAssets(estateId),
    enabled: Boolean(estateId),
  });

  return (
    <>
      <PageHeader title={t('assets.catalogue')} backTo="/" actions={
        <Button asChild variant="outline"><Link to="/aset/pinjaman">{t('assets.my_loans')}</Link></Button>
      } />
      {assets.isPending && <p role="status">{t('common.loading')}</p>}
      {assets.isError && (
        <Alert variant="danger" title={t('assets.load_error')} action={
          <Button variant="outline" onClick={() => void assets.refetch()}>{t('common.retry')}</Button>
        } />
      )}
      {assets.isSuccess && (assets.data.length === 0 ? (
        <EmptyState title={t('assets.catalogue_empty')} icon={<Package aria-hidden="true" />} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {assets.data.map((asset) => (
            <li key={asset.id} className="min-w-0">
              <Link to="/aset/$id" params={{ id: asset.id }} className="sp-focus block h-full rounded-2xl">
                <Card className="h-full space-y-3 break-words hover:border-action">
                  <AssetPhotos paths={asset.photo_paths.slice(0, 1)} name={asset.name} fallback />
                  <div className="space-y-1">
                    <CardTitle>{asset.name}</CardTitle>
                    <CardDescription>
                      {asset.category ?? t(`assets.kinds.${asset.kind}`)} · {t('assets.stock', { count: asset.total_quantity })}
                    </CardDescription>
                    <p className="text-sm font-semibold">
                      {asset.is_borrowable
                        ? (asset.rental_fee ? t('assets.rent_amount', { amount: formatRupiah(asset.rental_fee) }) : t('assets.free'))
                        : t('assets.not_borrowable')}
                    </p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ))}
    </>
  );
}
