import { useQuery } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/features/auth/useAuth';
import { formatRupiah } from '@/lib/format';
import { getAssetPhotoUrls, type Asset } from './api';

export function AssetPhotos({ paths, name, privatePhotos = false, fallback = false }: {
  paths: string[];
  name: string;
  privatePhotos?: boolean;
  fallback?: boolean;
}) {
  const { t } = useTranslation();
  const { session, claims } = useAuth();
  const seconds = privatePhotos ? 120 : 3600;
  const photos = useQuery({
    queryKey: ['assets', 'photos', paths, seconds, session?.user.id, claims?.claims_version, claims?.aal],
    queryFn: () => getAssetPhotoUrls(paths, seconds),
    enabled: paths.length > 0,
    staleTime: (seconds - 30) * 1000,
  });

  if (paths.length === 0) {
    return fallback ? (
      <div className="grid aspect-[16/9] place-items-center rounded-[10px] bg-surface-subtle">
        <Package className="h-10 w-10 text-text-muted" aria-hidden="true" />
      </div>
    ) : null;
  }

  if (photos.isPending) return <p role="status" className="text-sm text-text-muted">{t('common.loading')}</p>;
  if (photos.isError || photos.data.every(({ signedUrl }) => !signedUrl)) {
    return <p className="text-sm text-text-muted">{t('assets.photos_unavailable')}</p>;
  }

  return (
    <div className={paths.length === 1 ? '' : 'grid grid-cols-1 gap-2 sm:grid-cols-2'}>
      {photos.data.map(({ path, signedUrl }, index) => signedUrl && (
        <img
          key={path}
          src={signedUrl}
          alt={t('assets.photo_alt', { name, index: index + 1, count: paths.length })}
          className="aspect-[16/9] w-full rounded-[10px] bg-surface-subtle object-cover"
          loading="lazy"
        />
      ))}
    </div>
  );
}

export function AssetFacts({ asset }: { asset: Asset }) {
  const { t } = useTranslation();
  const facts = [
    [t('assets.kind'), t(`assets.kinds.${asset.kind}`)],
    [t('assets.quantity'), String(asset.total_quantity)],
    [t('assets.condition'), t(`assets.conditions.${asset.condition}`)],
    ...(asset.storage_location ? [[t('assets.storage'), asset.storage_location]] : []),
    [t('assets.loan_rule'), t(asset.is_borrowable ? 'assets.borrowable' : 'assets.not_borrowable')],
  ];

  if (asset.is_borrowable) facts.push(
    [t('assets.max_duration'), t('assets.duration_days', { count: asset.max_days })],
    [t('assets.approval_rule'), t(asset.requires_approval ? 'assets.approval_required' : 'assets.auto_approval')],
    [t('assets.rental_fee'), asset.rental_fee ? formatRupiah(asset.rental_fee) : t('assets.free')],
    [t('assets.deposit'), formatRupiah(asset.deposit)],
  );

  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 min-[380px]:grid-cols-2">
      {facts.map(([label, value]) => (
        <div key={label} className="min-w-0 break-words">
          <dt className="text-sm text-text-muted">{label}</dt>
          <dd className="font-semibold text-text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
