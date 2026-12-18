import { useQuery } from '@tanstack/react-query';
import { MessageCircle } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatRupiah } from '@/lib/format';
import { formatPhoneDisplay } from '@/lib/phone';
import { getBusinessPhotoUrl, type DirectoryBusiness, type Product } from './api';
import { useBusinessProducts, useBusinessScope, useBusinessUnits } from './queries';

export function BusinessPhotoImage({
  path,
  alt,
  className,
}: {
  path: string;
  alt: string;
  className: string;
}) {
  const { estateId, ownerId, queryKey } = useBusinessScope();
  const photo = useQuery({
    queryKey: [...queryKey, estateId, ownerId, 'photo', path],
    queryFn: () => getBusinessPhotoUrl(path),
    staleTime: 4 * 60_000,
  });
  if (!photo.data) return null;
  return <img src={photo.data} alt={alt} className={className} loading="lazy" />;
}

export function ProductPrice({ product }: { product: Product }) {
  const { t } = useTranslation();
  if (product.price === null) return null;
  const price = formatRupiah(product.price);
  return (
    <p className="num text-sm font-medium text-text">
      {product.price_is_starting ? t('umkm.starting_price', { price }) : price}
    </p>
  );
}

export function ProductInfo({
  product,
  photoSize = 'h-24 w-24',
}: {
  product: Product;
  photoSize?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 items-start gap-3">
      {product.photo_path && (
        <BusinessPhotoImage
          path={product.photo_path}
          alt={t('umkm.product_photo_alt', { name: product.name })}
          className={`${photoSize} shrink-0 rounded-xl border border-divider object-cover`}
        />
      )}
      <div className="min-w-0 space-y-1 break-words">
        <h3 className="font-semibold">{product.name}</h3>
        {product.description && (
          <p className="whitespace-pre-wrap text-sm text-text-muted">{product.description}</p>
        )}
        <ProductPrice product={product} />
        <p className="text-sm text-text-muted">
          {t(product.is_available ? 'umkm.available' : 'umkm.unavailable')}
        </p>
      </div>
    </div>
  );
}

function ProductOrderButton({
  product,
  business,
  unitLabel,
}: {
  product: Product;
  business: DirectoryBusiness;
  unitLabel: string;
}) {
  const { t } = useTranslation();
  const message = t('umkm.whatsapp_product_message', {
    unit: unitLabel,
    app: t('app.name'),
    product: product.name,
    name: business.name,
  });
  return (
    <Button asChild variant="outline" className="shrink-0">
      <a
        href={`https://wa.me/${business.whatsapp}?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('umkm.order_product_named', { name: product.name })}
      >
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
        {t('umkm.order_whatsapp')}
      </a>
    </Button>
  );
}

export function BusinessDetails({
  business,
  orderable = false,
}: {
  business: DirectoryBusiness;
  // Only the resident directory offers ordering; moderators reviewing a listing do not.
  orderable?: boolean;
}) {
  const { t } = useTranslation();
  const products = useBusinessProducts(business.id);
  const units = useBusinessUnits();
  const unitLabel = orderable ? units.data?.[0]?.label : undefined;
  const gallery = [business.logo_path, ...business.photo_paths].filter((path): path is string =>
    Boolean(path),
  );
  const instagramName = business.instagram;
  return (
    <div className="space-y-5">
      {gallery.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {gallery.map((path, index) => (
            <li key={`${path}-${index}`}>
              <BusinessPhotoImage
                path={path}
                alt={t('umkm.photo_alt', {
                  name: business.name,
                  index: index + 1,
                  total: gallery.length,
                })}
                className="aspect-square w-full rounded-2xl border border-divider bg-surface-subtle object-cover"
              />
            </li>
          ))}
        </ul>
      )}
      <Card className="space-y-3">
        <h2 className="font-bold">{t('umkm.about')}</h2>
        {business.description && (
          <p className="whitespace-pre-wrap break-words">{business.description}</p>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold">{t('umkm.category')}</dt>
            <dd>{t(`umkm.categories.${business.category}`)}</dd>
          </div>
          {business.open_hours && (
            <div>
              <dt className="font-semibold">{t('umkm.open_hours')}</dt>
              <dd className="whitespace-pre-wrap break-words">{business.open_hours}</dd>
            </div>
          )}
          <div>
            <dt className="font-semibold">{t('umkm.delivery')}</dt>
            <dd>{t(business.delivers ? 'umkm.delivery_yes' : 'umkm.delivery_no')}</dd>
          </div>
          <div>
            <dt className="font-semibold">{t('umkm.whatsapp')}</dt>
            <dd>{formatPhoneDisplay(business.whatsapp)}</dd>
          </div>
          {instagramName && (
            <div>
              <dt className="font-semibold">{t('umkm.instagram')}</dt>
              <dd>
                <a
                  className="sp-focus inline-flex min-h-[44px] items-center break-all text-action-text underline"
                  href={`https://www.instagram.com/${encodeURIComponent(instagramName)}/`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  @{instagramName}
                </a>
              </dd>
            </div>
          )}
        </dl>
      </Card>
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{t('umkm.products')}</h2>
        {products.isPending ? (
          <p role="status">{t('common.loading')}</p>
        ) : products.isError ? (
          <Alert
            variant="danger"
            title={t('umkm.load_failed')}
            action={
              <Button variant="outline" onClick={() => void products.refetch()}>
                {t('common.retry')}
              </Button>
            }
          />
        ) : products.data.length === 0 ? (
          <p className="text-sm text-text-muted">{t('umkm.no_products')}</p>
        ) : (
          <ul className="space-y-3">
            {products.data.map((product) => (
              <li key={product.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3">
                  <ProductInfo product={product} />
                  {unitLabel && product.is_available && (
                    <ProductOrderButton product={product} business={business} unitLabel={unitLabel} />
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
