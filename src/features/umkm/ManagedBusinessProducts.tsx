import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { Product } from './api';
import { BusinessPhotoImage, ProductPrice } from './BusinessDetails';
import { useBusinessProducts } from './queries';

export function ManagedBusinessProducts({
  businessId,
  editable,
  active,
  busy,
  onEdit,
  onRemove,
  onAvailability,
}: {
  businessId: string;
  editable: boolean;
  active: boolean;
  busy: boolean;
  onEdit: (product: Product | null) => void;
  onRemove: (product: Product) => void;
  onAvailability: (product: Product) => void;
}) {
  const { t } = useTranslation();
  const products = useBusinessProducts(businessId);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{t('umkm.products')}</h2>
        {editable &&
          products.isSuccess &&
          (products.data.length >= 30 ? (
            <p className="text-sm text-text-muted">{t('umkm.product_limit')}</p>
          ) : (
            <Button type="button" variant="outline" disabled={busy} onClick={() => onEdit(null)}>
              {t('umkm.add_product')}
            </Button>
          ))}
      </div>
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
        <ul className="divide-y divide-divider">
          {products.data.map((product) => (
            <li key={product.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="flex min-w-0 items-start gap-3">
                {product.photo_path && (
                  <BusinessPhotoImage
                    path={product.photo_path}
                    alt={t('umkm.product_photo_alt', { name: product.name })}
                    className="h-16 w-16 shrink-0 rounded-[10px] object-cover"
                  />
                )}
                <div className="min-w-0 space-y-1 break-words">
                  <h3 className="font-semibold">{product.name}</h3>
                  <ProductPrice product={product} />
                  <p className="text-sm text-text-muted">
                    {t(product.is_available ? 'umkm.available' : 'umkm.unavailable')}
                  </p>
                </div>
              </div>
              {editable ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t('umkm.edit_named', { name: product.name })}
                    disabled={busy}
                    onClick={() => onEdit(product)}
                  >
                    {t('common.edit')}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={t('umkm.delete_named', { name: product.name })}
                    disabled={busy}
                    onClick={() => onRemove(product)}
                  >
                    {t('common.delete')}
                  </Button>
                </div>
              ) : (
                active && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onAvailability(product)}
                  >
                    {t(product.is_available ? 'umkm.mark_unavailable' : 'umkm.mark_available', {
                      name: product.name,
                    })}
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
