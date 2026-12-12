import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { getAssetPhotoUrls } from '@/features/assets/api';
import { useOperationsAccess } from '@/features/maintenance/access';

/** Signed-URL photo grid for the private "media" bucket. */
export function PhotoGallery({ paths, label }: { paths: string[]; label: string }) {
  const { t } = useTranslation();
  const { scope } = useOperationsAccess();
  const photos = useQuery({
    queryKey: ['media-photos', paths, ...scope],
    queryFn: () => getAssetPhotoUrls(paths, 600),
    enabled: paths.length > 0,
    staleTime: 9 * 60_000,
  });

  if (paths.length === 0) return null;
  if (photos.isPending) return <p role="status" className="text-sm text-text-muted">{t('common.loading')}</p>;
  if (photos.isError || photos.data.every(({ signedUrl }) => !signedUrl)) {
    return <p className="text-sm text-text-muted">{t('facilities.photos_unavailable')}</p>;
  }

  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {photos.data.map(({ path, signedUrl }, index) =>
        signedUrl ? (
          <li key={path}>
            <a className="sp-focus block rounded-xl" href={signedUrl} target="_blank" rel="noreferrer">
              <img
                src={signedUrl}
                alt={t('facilities.photo_alt', { label, index: index + 1, count: paths.length })}
                className="aspect-[16/9] w-full rounded-xl bg-surface-subtle object-cover"
                loading="lazy"
              />
            </a>
          </li>
        ) : null,
      )}
    </ul>
  );
}
