import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CircleCheck, CircleSlash, Plus, Store } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useOperationsAccess } from '@/features/maintenance/access';
import { toAppError } from '@/lib/errors';
import { vendorCategories, vendorStatuses } from './constants';
import { VendorDialog } from './VendorDialog';
import { listVendors, saveVendor, type VendorDraft } from './api';

export function AdminVendorsPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { estateId, scope, canManageOperations } = useOperationsAccess();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);

  const vendors = useQuery({
    queryKey: ['vendors', estateId, ...scope],
    queryFn: () => listVendors(estateId),
    enabled: Boolean(estateId),
  });
  const create = useMutation({
    mutationFn: (draft: VendorDraft) => saveVendor(estateId, null, draft),
    onSuccess: (id) => {
      setCreating(false);
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
      toast.success(t('vendors.saved'));
      void navigate({ to: '/admin/vendor/$id', params: { id } });
    },
  });

  const all = vendors.data ?? [];
  const visible = all.filter((item) => {
    const needle = search.trim().toLowerCase();
    return (
      (!category || item.category === category) &&
      (!status || item.status === status) &&
      (!needle ||
        item.name.toLowerCase().includes(needle) ||
        (item.contact_name ?? '').toLowerCase().includes(needle))
    );
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('vendors.title')}
        subtitle={t('vendors.subtitle')}
        actions={
          canManageOperations ? (
            <Button
              onClick={() => {
                create.reset();
                setCreating(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t('vendors.add')}
            </Button>
          ) : undefined
        }
      />
      {vendors.isPending && <p role="status">{t('common.loading')}</p>}
      {vendors.isError && (
        <Alert
          variant="danger"
          title={t(toAppError(vendors.error).messageKey)}
          action={
            <Button variant="outline" onClick={() => void vendors.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {vendors.isSuccess && (
        <>
          <StatGrid>
            <StatCard label={t('vendors.stat_total')} value={all.length} icon={Store} />
            <StatCard
              label={t('status.vendor.active')}
              value={all.filter((v) => v.status === 'active').length}
              icon={CircleCheck}
              tone="success"
            />
            <StatCard
              label={t('status.vendor.inactive')}
              value={all.filter((v) => v.status === 'inactive').length}
              icon={CircleSlash}
            />
            <StatCard
              label={t('status.vendor.blocked')}
              value={all.filter((v) => v.status === 'blocked').length}
              icon={CircleSlash}
              tone="danger"
            />
          </StatGrid>
          <FilterBar label={t('vendors.filters')}>
            <FormField label={t('common.search')}>
              <Input
                type="search"
                value={search}
                placeholder={t('vendors.search_placeholder')}
                onChange={(event) => setSearch(event.target.value)}
              />
            </FormField>
            <FormField label={t('vendors.category')}>
              <select
                className="sp-field"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">{t('vendors.all_categories')}</option>
                {vendorCategories.map((value) => (
                  <option key={value} value={value}>
                    {t(`vendors.categories.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t('vendors.status')}>
              <select
                className="sp-field"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">{t('vendors.all_statuses')}</option>
                {vendorStatuses.map((value) => (
                  <option key={value} value={value}>
                    {t(`status.vendor.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
          </FilterBar>
          {visible.length === 0 ? (
            <EmptyState
              title={t(all.length === 0 ? 'vendors.empty' : 'vendors.empty_filtered')}
              icon={<Store aria-hidden="true" />}
            />
          ) : (
            <DataPanel title={t('vendors.list')} count={visible.length} flush>
              <div {...scrollRegionProps('Tabel vendor')}>
                <table className="sp-table sp-table--stack">
                  <thead>
                    <tr>
                      <th scope="col">{t('vendors.name')}</th>
                      <th scope="col">{t('vendors.category')}</th>
                      <th scope="col">{t('vendors.contact')}</th>
                      <th scope="col">{t('vendors.bank_account')}</th>
                      <th scope="col">{t('vendors.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <tr key={item.id}>
                        <td data-label={t('vendors.name')} className="font-semibold">
                          <Link
                            to="/admin/vendor/$id"
                            params={{ id: item.id }}
                            className="sp-focus rounded-md text-action underline-offset-2 hover:underline"
                          >
                            {item.name}
                          </Link>
                        </td>
                        <td data-label={t('vendors.category')}>
                          {t(`vendors.categories.${item.category}`)}
                        </td>
                        <td data-label={t('vendors.contact')}>
                          {[item.contact_name, item.phone].filter(Boolean).join(' · ') || '-'}
                        </td>
                        <td data-label={t('vendors.bank_account')} className="num">
                          {item.bank_account_masked ?? '-'}
                        </td>
                        <td data-label={t('vendors.status')}>
                          <StatusBadge domain="vendor" value={item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataPanel>
          )}
        </>
      )}
      {creating && (
        <VendorDialog
          vendor={null}
          saving={create.isPending}
          error={create.error}
          onSave={(draft) => create.mutate(draft)}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
