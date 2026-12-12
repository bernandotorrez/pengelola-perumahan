import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CircleCheck, Coins, Hourglass, Star } from '@/components/icons';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOperationsAccess } from '@/features/maintenance/access';
import { toAppError } from '@/lib/errors';
import { ContractsPanel } from './ContractsPanel';
import { VendorBankPanel } from './VendorBankPanel';
import { VendorDialog } from './VendorDialog';
import { VendorHistoryPanel, VendorRatingsPanel } from './VendorHistoryPanel';
import { getVendor, getVendorOverview, saveVendor, type VendorDraft } from './api';

export function VendorDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, scope, canManageOperations } = useOperationsAccess();
  const [editing, setEditing] = useState(false);

  const vendor = useQuery({
    queryKey: ['vendors', estateId, id, ...scope],
    queryFn: () => getVendor(estateId, id),
    enabled: Boolean(estateId),
  });
  const overview = useQuery({
    queryKey: ['vendors', estateId, id, 'overview', ...scope],
    queryFn: () => getVendorOverview(id),
    enabled: Boolean(estateId),
  });
  const save = useMutation({
    mutationFn: (draft: VendorDraft) => {
      if (!vendor.data) throw new Error('Vendor not loaded');
      return saveVendor(estateId, vendor.data, draft);
    },
    onSuccess: () => {
      setEditing(false);
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
      toast.success(t('vendors.saved'));
    },
  });

  const data = vendor.data;
  const stats = overview.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title={data?.name ?? t('vendors.title')}
        backTo="/admin/vendor"
        actions={
          data && canManageOperations ? (
            <Button variant="outline" onClick={() => { save.reset(); setEditing(true); }}>
              {t('vendors.edit')}
            </Button>
          ) : undefined
        }
      />
      {vendor.isPending && <p role="status">{t('common.loading')}</p>}
      {vendor.isError && <Alert variant="danger">{t(toAppError(vendor.error).messageKey)}</Alert>}
      {vendor.isSuccess && !data && <Alert variant="warning">{t('vendors.not_found')}</Alert>}
      {data && (
        <>
          {stats && (
            <StatGrid>
              <StatCard label={t('vendors.stat_done')} value={stats.done_count} hint={t('vendors.stat_of', { total: stats.ticket_count })} icon={CircleCheck} tone="success" />
              <StatCard
                label={t('vendors.stat_rating')}
                value={stats.rating_count > 0 ? Number(stats.rating_average).toFixed(1) : '-'}
                hint={t('vendors.stat_rating_count', { count: stats.rating_count })}
                icon={Star}
                tone="warning"
              />
              <StatCard label={t('vendors.stat_paid')} value={<Money amount={stats.total_paid} />} icon={Coins} />
              <StatCard label={t('vendors.stat_pending')} value={<Money amount={stats.pending_amount} />} icon={Hourglass} tone="info" />
            </StatGrid>
          )}
          <Tabs defaultValue="profile">
            <TabsList aria-label={data.name}>
              <TabsTrigger value="profile">{t('vendors.tab_profile')}</TabsTrigger>
              <TabsTrigger value="contracts">{t('vendors.contracts')}</TabsTrigger>
              <TabsTrigger value="history">{t('vendors.tab_history')}</TabsTrigger>
              <TabsTrigger value="ratings">{t('vendors.ratings')}</TabsTrigger>
            </TabsList>
            <TabsContent value="profile" className="space-y-4">
              <Card className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge domain="vendor" value={data.status} />
                  <span>{t(`vendors.categories.${data.category}`)}</span>
                </div>
                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 min-[380px]:grid-cols-2 lg:grid-cols-3">
                  <Fact label={t('vendors.contact_name')} value={data.contact_name} />
                  <Fact
                    label={t('vendors.phone')}
                    value={data.phone ? <a className="sp-focus rounded-md text-action underline" href={`tel:${data.phone}`}>{data.phone}</a> : null}
                  />
                  <Fact
                    label={t('vendors.email')}
                    value={data.email ? <a className="sp-focus rounded-md text-action underline" href={`mailto:${data.email}`}>{data.email}</a> : null}
                  />
                  <Fact label={t('vendors.address')} value={data.address} />
                  <Fact label={t('vendors.notes')} value={data.notes} />
                </dl>
              </Card>
              <VendorBankPanel vendor={data} />
            </TabsContent>
            <TabsContent value="contracts"><ContractsPanel vendorId={data.id} /></TabsContent>
            <TabsContent value="history"><VendorHistoryPanel vendorId={data.id} /></TabsContent>
            <TabsContent value="ratings"><VendorRatingsPanel vendorId={data.id} /></TabsContent>
          </Tabs>
        </>
      )}
      {editing && data && (
        <VendorDialog
          vendor={data}
          saving={save.isPending}
          error={save.error}
          onSave={(draft) => save.mutate(draft)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 break-words">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="font-semibold text-text">{value || '-'}</dd>
    </div>
  );
}
