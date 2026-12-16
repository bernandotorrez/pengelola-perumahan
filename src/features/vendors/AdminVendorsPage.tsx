import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CircleCheck, CircleSlash, Plus, Store } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { usePageState } from '@/components/common/usePageState';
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
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { vendorCategories, vendorStatuses } from './constants';
import { VendorDialog } from './VendorDialog';
import { getVendorCounts, listVendorsPage, saveVendor, type VendorDraft } from './api';

export function AdminVendorsPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { estateId, scope, canManageOperations } = useOperationsAccess();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);

  const debouncedSearch = useDebouncedValue(search);
  const paging = usePageState(`${category}|${status}|${debouncedSearch}`);
  const vendors = useQuery({
    queryKey: ['vendors', estateId, ...scope, 'page', category, status, debouncedSearch, paging.page, paging.pageSize],
    queryFn: () =>
      listVendorsPage(
        estateId,
        { search: debouncedSearch, category: category || undefined, status: status || undefined },
        paging.page,
        paging.pageSize,
      ),
    enabled: Boolean(estateId),
    placeholderData: keepPreviousData,
  });
  const counts = useQuery({
    queryKey: ['vendors', estateId, ...scope, 'counts'],
    queryFn: () => getVendorCounts(estateId),
    enabled: Boolean(estateId),
  });
  const { clampTo } = paging;
  const vendorsTotal = vendors.data?.total;
  useEffect(() => {
    if (vendorsTotal !== undefined) clampTo(vendorsTotal);
  }, [vendorsTotal, clampTo]);
  const create = useMutation({
    mutationFn: (draft: VendorDraft) => saveVendor(estateId, null, draft),
    onSuccess: (id) => {
      setCreating(false);
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
      toast.success(t('vendors.saved'));
      void navigate({ to: '/admin/vendor/$id', params: { id } });
    },
  });

  const visible = vendors.data?.rows ?? [];
  const vendorCounts = counts.data ?? { total: 0, active: 0, inactive: 0, blocked: 0 };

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
            <StatCard label={t('vendors.stat_total')} value={vendorCounts.total} icon={Store} />
            <StatCard
              label={t('status.vendor.active')}
              value={vendorCounts.active}
              icon={CircleCheck}
              tone="success"
            />
            <StatCard
              label={t('status.vendor.inactive')}
              value={vendorCounts.inactive}
              icon={CircleSlash}
            />
            <StatCard
              label={t('status.vendor.blocked')}
              value={vendorCounts.blocked}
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
              title={t(vendorCounts.total === 0 ? 'vendors.empty' : 'vendors.empty_filtered')}
              icon={<Store aria-hidden="true" />}
            />
          ) : (
            <DataPanel title={t('vendors.list')} count={vendors.data?.total ?? 0} flush>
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
              <PaginationBar
                page={paging.page}
                pageSize={paging.pageSize}
                total={vendors.data?.total ?? 0}
                onPageChange={paging.setPage}
                onPageSizeChange={paging.setPageSize}
                loading={vendors.isPlaceholderData}
              />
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
