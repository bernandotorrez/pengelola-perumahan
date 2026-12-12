import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Building2, CircleAlert, CircleCheck, CircleX, Plus } from '@/components/icons';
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
import { facilityConditions, facilityTypes } from './constants';
import { FacilityDialog } from './FacilityDialog';
import {
  listFacilities,
  listFacilityBlocks,
  saveFacility,
  type Facility,
  type FacilityDraft,
} from './api';

export function AdminFacilitiesPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, scope, canManageOperations } = useOperationsAccess();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [condition, setCondition] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [editor, setEditor] = useState<{ facility: Facility | null } | null>(null);

  const facilities = useQuery({
    queryKey: ['facilities', estateId, ...scope],
    queryFn: () => listFacilities(estateId),
    enabled: Boolean(estateId),
  });
  const blocks = useQuery({
    queryKey: ['facility-blocks', estateId, ...scope],
    queryFn: () => listFacilityBlocks(estateId),
    enabled: Boolean(estateId),
  });
  const save = useMutation({
    mutationFn: ({ draft, files }: { draft: FacilityDraft; files: File[] }) =>
      saveFacility(estateId, editor?.facility ?? null, draft, files),
    onSuccess: () => {
      setEditor(null);
      void client.invalidateQueries({ queryKey: ['facilities', estateId] });
      toast.success(t('facilities.saved'));
    },
  });

  const blockCodes = useMemo(
    () => new Map(blocks.data?.map(({ id, code }) => [id, code])),
    [blocks.data],
  );
  const all = facilities.data ?? [];
  const active = all.filter((item) => item.is_active);
  const visible = all.filter((item) => {
    const needle = search.trim().toLowerCase();
    return (
      (showInactive || item.is_active) &&
      (!type || item.type === type) &&
      (!condition || item.condition === condition) &&
      (!needle ||
        item.name.toLowerCase().includes(needle) ||
        (item.location_text ?? '').toLowerCase().includes(needle))
    );
  });

  function openEditor(facility: Facility | null) {
    save.reset();
    setEditor({ facility });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('facilities.title')}
        subtitle={t('facilities.subtitle')}
        actions={
          canManageOperations ? (
            <Button onClick={() => openEditor(null)}>
              <Plus className="size-4" aria-hidden="true" />
              {t('facilities.add')}
            </Button>
          ) : undefined
        }
      />

      {facilities.isPending && <p role="status">{t('common.loading')}</p>}
      {facilities.isError && (
        <Alert
          variant="danger"
          title={t(toAppError(facilities.error).messageKey)}
          action={
            <Button variant="outline" onClick={() => void facilities.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      )}

      {facilities.isSuccess && (
        <>
          <StatGrid>
            <StatCard label={t('facilities.stat_total')} value={active.length} icon={Building2} />
            <StatCard
              label={t('status.facility.good')}
              value={active.filter((item) => item.condition === 'good').length}
              icon={CircleCheck}
              tone="success"
            />
            <StatCard
              label={t('status.facility.needs_attention')}
              value={active.filter((item) => item.condition === 'needs_attention').length}
              icon={CircleAlert}
              tone="warning"
            />
            <StatCard
              label={t('status.facility.broken')}
              value={active.filter((item) => item.condition === 'broken').length}
              icon={CircleX}
              tone="danger"
            />
          </StatGrid>

          <FilterBar label={t('facilities.filters')}>
            <FormField label={t('common.search')}>
              <Input
                type="search"
                value={search}
                placeholder={t('facilities.search_placeholder')}
                onChange={(event) => setSearch(event.target.value)}
              />
            </FormField>
            <FormField label={t('facilities.type')}>
              <select
                className="sp-field"
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                <option value="">{t('facilities.all_types')}</option>
                {facilityTypes.map((value) => (
                  <option key={value} value={value}>
                    {t(`facilities.types.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t('facilities.condition')}>
              <select
                className="sp-field"
                value={condition}
                onChange={(event) => setCondition(event.target.value)}
              >
                <option value="">{t('facilities.all_conditions')}</option>
                {facilityConditions.map((value) => (
                  <option key={value} value={value}>
                    {t(`status.facility.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <label className="flex min-h-[44px] items-center gap-3 self-end">
              <input
                className="sp-focus h-4 w-4 accent-action"
                type="checkbox"
                checked={showInactive}
                onChange={(event) => setShowInactive(event.target.checked)}
              />
              {t('facilities.show_inactive')}
            </label>
          </FilterBar>

          {visible.length === 0 ? (
            <EmptyState
              title={t(all.length === 0 ? 'facilities.empty' : 'facilities.empty_filtered')}
              description={
                all.length === 0 && canManageOperations ? t('facilities.empty_hint') : undefined
              }
              icon={<Building2 aria-hidden="true" />}
            />
          ) : (
            <DataPanel title={t('facilities.list')} count={visible.length} flush>
              <div {...scrollRegionProps('Tabel fasilitas')}>
                <table className="sp-table sp-table--stack">
                  <thead>
                    <tr>
                      <th scope="col">{t('facilities.name')}</th>
                      <th scope="col">{t('facilities.type')}</th>
                      <th scope="col">{t('facilities.location')}</th>
                      <th scope="col">{t('facilities.condition')}</th>
                      <th scope="col">{t('facilities.photos')}</th>
                      {canManageOperations && <th scope="col">{t('facilities.actions')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
                      <tr key={item.id}>
                        <td data-label={t('facilities.name')} className="font-semibold">
                          {item.name}
                          {!item.is_active && (
                            <span className="ml-2 text-sm font-normal text-text-muted">
                              {t('facilities.inactive')}
                            </span>
                          )}
                        </td>
                        <td data-label={t('facilities.type')}>
                          {t(`facilities.types.${item.type}`)}
                        </td>
                        <td data-label={t('facilities.location')}>
                          {[
                            item.block_id
                              ? t('facilities.block_label', {
                                  code: blockCodes.get(item.block_id) ?? '?',
                                })
                              : null,
                            item.location_text,
                          ]
                            .filter(Boolean)
                            .join(' · ') || '-'}
                        </td>
                        <td data-label={t('facilities.condition')}>
                          <StatusBadge domain="facility" value={item.condition} />
                        </td>
                        <td data-label={t('facilities.photos')} className="num">
                          {item.photo_paths.length}
                        </td>
                        {canManageOperations && (
                          <td data-label={t('facilities.actions')}>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={t('facilities.edit_named', { name: item.name })}
                              onClick={() => openEditor(item)}
                            >
                              {t('common.edit')}
                            </Button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataPanel>
          )}
        </>
      )}

      {editor && (
        <FacilityDialog
          key={editor.facility?.id ?? 'new'}
          facility={editor.facility}
          blocks={blocks.data ?? []}
          saving={save.isPending}
          error={save.error}
          onSave={(draft, files) => save.mutate({ draft, files })}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
