import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Store } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import {
  createBusiness,
  deleteBusiness,
  deleteBusinessProduct,
  listOwnedBusinesses,
  saveBusinessGallery,
  saveBusinessProduct,
  setBusinessOwnerStatus,
  setProductAvailability,
  submitBusiness,
  updateBusiness,
  type Product,
} from './api';
import { BusinessDialog } from './BusinessDialog';
import { BusinessForm } from './BusinessForm';
import { BusinessMediaForm } from './BusinessMediaForm';
import { BusinessProductForm } from './BusinessProductForm';
import { ManagedBusinessProducts } from './ManagedBusinessProducts';
import { businessQueryKey, useBusinessScope, useBusinessUnits } from './queries';

type OwnerDialog =
  | { kind: 'create' | 'edit' | 'gallery' | 'submit' | 'reopen' | 'deactivate' | 'delete_business' }
  | { kind: 'product'; product: Product | null }
  | { kind: 'delete_product'; product: Product };

export function OwnerBusinessesPage() {
  const { t } = useTranslation();
  const { estateId, ownerId, queryKey } = useBusinessScope();
  const client = useQueryClient();
  const units = useBusinessUnits();
  const [selectedId, setSelectedId] = useState('');
  const [dialog, setDialog] = useState<OwnerDialog | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const addButtonId = useId();
  const businesses = useQuery({
    queryKey: [...queryKey, estateId, ownerId, 'owned'],
    enabled: Boolean(estateId && ownerId),
    queryFn: () => listOwnedBusinesses(estateId, ownerId),
  });
  const selected = businesses.data?.find(({ id }) => id === selectedId) ?? businesses.data?.[0];
  const editable = selected && ['draft', 'rejected', 'inactive'].includes(selected.status);
  const active = selected?.status === 'active';

  const mutation = useMutation({
    mutationFn: (action: () => Promise<string | void>) => action(),
    onSuccess: async (id) => {
      if (id) setSelectedId(id);
      await client.invalidateQueries({ queryKey: businessQueryKey });
      setDialog(null);
      toast.success(t('umkm.saved'));
      if (!trigger.current?.isConnected) document.getElementById(addButtonId)?.focus();
    },
  });

  function open(next: OwnerDialog) {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    mutation.reset();
    setDialog(next);
  }

  function close() {
    setDialog(null);
    mutation.reset();
  }

  function confirmAction() {
    if (!selected || !dialog) return;
    switch (dialog.kind) {
      case 'submit':
        mutation.mutate(() => submitBusiness(selected.id));
        break;
      case 'reopen':
        mutation.mutate(() => setBusinessOwnerStatus(selected.id, 'draft'));
        break;
      case 'deactivate':
        mutation.mutate(() => setBusinessOwnerStatus(selected.id, 'inactive'));
        break;
      case 'delete_business':
        mutation.mutate(() => deleteBusiness(selected));
        break;
      case 'delete_product': {
        const product = dialog.product;
        mutation.mutate(() => deleteBusinessProduct(product));
        break;
      }
    }
  }

  const titleKey = dialog?.kind === 'product' && dialog.product ? 'edit_product' : dialog?.kind;
  const describedName = dialog?.kind === 'delete_product' ? dialog.product.name : selected?.name;
  const dialogTitle = titleKey ? t(`umkm.actions.${titleKey}`) : '';
  const description = dialog ? t(`umkm.action_help.${dialog.kind}`, { name: describedName }) : '';

  return (
    <div className="space-y-4 [overflow-wrap:anywhere]">
      <PageHeader
        title={t('umkm.my_businesses')}
        backTo="/umkm"
        actions={
          <Button
            id={addButtonId}
            disabled={!units.data?.length || mutation.isPending}
            onClick={() => open({ kind: 'create' })}
          >
            {t('umkm.actions.create')}
          </Button>
        }
      />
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
      {businesses.isPending ? (
        <p role="status">{t('common.loading')}</p>
      ) : businesses.isError ? (
        <Alert
          variant="danger"
          title={t('umkm.load_failed')}
          action={
            <Button variant="outline" onClick={() => void businesses.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : selected ? (
        <>
          {businesses.data.length > 1 && (
            <FormField label={t('umkm.choose_business')}>
              <select
                value={selected.id}
                disabled={mutation.isPending}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  mutation.reset();
                }}
                className="focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2"
              >
                {businesses.data.map((business) => (
                  <option key={business.id} value={business.id}>
                    {business.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 break-words">
              <h2 className="max-w-full text-lg font-bold">{selected.name}</h2>
              <StatusBadge domain="business" value={selected.status} />
            </div>
            {selected.status === 'rejected' && selected.rejection_reason && (
              <Alert variant="warning" title={t('umkm.rejection_reason')}>
                <p className="whitespace-pre-wrap break-words">{selected.rejection_reason}</p>
              </Alert>
            )}
            {editable ? (
              <div className="flex flex-wrap gap-2">
                <Button disabled={mutation.isPending} onClick={() => open({ kind: 'submit' })}>
                  {t('umkm.actions.submit')}
                </Button>
                <Button
                  variant="outline"
                  disabled={mutation.isPending}
                  onClick={() => open({ kind: 'edit' })}
                >
                  {t('umkm.actions.edit')}
                </Button>
                <Button
                  variant="outline"
                  disabled={mutation.isPending}
                  onClick={() => open({ kind: 'gallery' })}
                >
                  {t('umkm.actions.gallery')}
                </Button>
                {selected.status === 'draft' && (
                  <Button
                    variant="ghost"
                    disabled={mutation.isPending}
                    onClick={() => open({ kind: 'delete_business' })}
                  >
                    {t('umkm.actions.delete_business')}
                  </Button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={mutation.isPending}
                  onClick={() => open({ kind: 'reopen' })}
                >
                  {t(active ? 'umkm.edit_active' : 'umkm.withdraw')}
                </Button>
                {active && (
                  <Button
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() => open({ kind: 'deactivate' })}
                  >
                    {t('umkm.actions.deactivate')}
                  </Button>
                )}
              </div>
            )}
          </Card>
          <Card>
            {!dialog && mutation.isError && (
              <Alert className="mb-3" variant="danger" title={t('umkm.save_failed')} />
            )}
            <ManagedBusinessProducts
              businessId={selected.id}
              editable={Boolean(editable)}
              active={active}
              busy={mutation.isPending}
              onEdit={(product) => open({ kind: 'product', product })}
              onRemove={(product) => open({ kind: 'delete_product', product })}
              onAvailability={(product) =>
                mutation.mutate(() => setProductAvailability(product, !product.is_available))
              }
            />
          </Card>
        </>
      ) : (
        <EmptyState title={t('umkm.no_businesses')} icon={<Store aria-hidden="true" />} />
      )}
      {dialog && (
        <BusinessDialog
          title={dialogTitle}
          description={description}
          pending={mutation.isPending}
          trigger={trigger}
          onClose={close}
        >
          {dialog.kind === 'create' && (
            <BusinessForm
              business={null}
              units={units.data ?? []}
              pending={mutation.isPending}
              failed={mutation.isError}
              onSave={(fields, unitId) =>
                mutation.mutate(() => createBusiness(estateId, ownerId, unitId, fields))
              }
            />
          )}
          {dialog.kind === 'edit' && selected && (
            <BusinessForm
              business={selected}
              units={[]}
              pending={mutation.isPending}
              failed={mutation.isError}
              onSave={(fields) =>
                mutation.mutate(() => updateBusiness(estateId, selected.id, fields))
              }
            />
          )}
          {dialog.kind === 'gallery' && selected && (
            <BusinessMediaForm
              business={selected}
              pending={mutation.isPending}
              failed={mutation.isError}
              onSave={(logo, photos) =>
                mutation.mutate(() => saveBusinessGallery(selected, logo, photos))
              }
            />
          )}
          {dialog.kind === 'product' && selected && (
            <BusinessProductForm
              product={dialog.product}
              pending={mutation.isPending}
              failed={mutation.isError}
              onSave={(fields, photo) =>
                mutation.mutate(() => saveBusinessProduct(selected, dialog.product, fields, photo))
              }
            />
          )}
          {['submit', 'reopen', 'deactivate', 'delete_business', 'delete_product'].includes(
            dialog.kind,
          ) && (
            <>
              {mutation.isError && <Alert variant="danger" title={t('umkm.save_failed')} />}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" disabled={mutation.isPending} onClick={close}>
                  {t('common.cancel')}
                </Button>
                <Button
                  variant={
                    dialog.kind === 'delete_business' || dialog.kind === 'delete_product'
                      ? 'destructive'
                      : 'primary'
                  }
                  disabled={mutation.isPending}
                  onClick={confirmAction}
                >
                  {t(mutation.isPending ? 'common.loading' : `umkm.actions.${dialog.kind}`)}
                </Button>
              </div>
            </>
          )}
        </BusinessDialog>
      )}
    </div>
  );
}
