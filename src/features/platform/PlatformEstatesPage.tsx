import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import {
  Building2,
  CircleCheck,
  CircleSlash,
  Copy,
  Home,
  Plus,
  UserPlus,
} from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/format';
import {
  listPlatformEstates,
  platformEstatesKey,
  setPlatformEstateActive,
  type CreatedEstate,
  type PlatformEstate,
} from './api';
import { CreateEstateDialog } from './CreateEstateDialog';
import { EstatePlanDialog } from './EstatePlanDialog';
import { platformErrorKey, toPlatformError } from './errors';
import { InviteAdminDialog, type InviteTarget } from './InviteAdminDialog';
import { estateHomeUrl } from './links';

type StatusFilter = 'all' | 'active' | 'inactive';

const matchesSearch = (estate: PlatformEstate, term: string): boolean => {
  const needle = term.trim().toLowerCase();
  return (
    needle.length === 0 ||
    estate.name.toLowerCase().includes(needle) ||
    estate.slug.toLowerCase().includes(needle)
  );
};

export function PlatformEstatesPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [creating, setCreating] = useState(false);
  const [inviting, setInviting] = useState<InviteTarget | null>(null);
  const [toggling, setToggling] = useState<PlatformEstate | null>(null);
  const [planning, setPlanning] = useState<PlatformEstate | null>(null);

  const estates = useQuery({ queryKey: platformEstatesKey, queryFn: listPlatformEstates });
  const all = useMemo(() => estates.data ?? [], [estates.data]);

  const toggle = useMutation({
    mutationFn: ({ estate }: { estate: PlatformEstate }) =>
      setPlatformEstateActive(estate.id, !estate.isActive),
    onSuccess: async (_, { estate }) => {
      await client.invalidateQueries({ queryKey: platformEstatesKey });
      toast.success(
        t(estate.isActive ? 'platform.deactivated' : 'platform.activated', { name: estate.name }),
      );
    },
    onSettled: () => setToggling(null),
  });

  const visible = useMemo(
    () =>
      all.filter(
        (estate) =>
          matchesSearch(estate, search) &&
          (status === 'all' || (status === 'active') === estate.isActive),
      ),
    [all, search, status],
  );

  const activeCount = all.filter((estate) => estate.isActive).length;
  const totalUnits = all.reduce((sum, estate) => sum + estate.unitsCount, 0);

  function inviteTarget(estate: Pick<CreatedEstate, 'id' | 'name' | 'slug'>): InviteTarget {
    return { id: estate.id, name: estate.name, slug: estate.slug };
  }

  async function copyLink(estate: PlatformEstate) {
    const url = estateHomeUrl(estate.slug);
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('platform.link_copied', { url }));
    } catch {
      toast.error(t('platform.link_copy_failed', { url }));
    }
  }

  const listError = estates.isError ? toPlatformError(estates.error) : null;
  const toggleError = toggle.isError ? toPlatformError(toggle.error) : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t('platform.title')}
        subtitle={t('platform.subtitle')}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" />
            {t('platform.create')}
          </Button>
        }
      />

      {estates.isPending ? <p role="status">{t('common.loading')}</p> : null}
      {listError ? (
        <Alert
          variant="danger"
          title={t('platform.load_failed')}
          action={
            <Button variant="outline" size="sm" onClick={() => void estates.refetch()}>
              {t('common.retry')}
            </Button>
          }
        >
          {t(platformErrorKey(listError.code))}
        </Alert>
      ) : null}
      {toggleError ? <Alert variant="danger">{t(platformErrorKey(toggleError.code))}</Alert> : null}

      {estates.isSuccess ? (
        <>
          <StatGrid>
            <StatCard label={t('platform.stat_total')} value={all.length} icon={Building2} />
            <StatCard
              label={t('platform.stat_active')}
              value={activeCount}
              icon={CircleCheck}
              tone="success"
            />
            <StatCard
              label={t('platform.stat_inactive')}
              value={all.length - activeCount}
              icon={CircleSlash}
            />
            <StatCard label={t('platform.stat_units')} value={totalUnits} icon={Home} />
          </StatGrid>

          <FilterBar label={t('platform.filters')}>
            <FormField label={t('platform.search')}>
              <Input
                type="search"
                value={search}
                placeholder={t('platform.search_placeholder')}
                onChange={(event) => setSearch(event.target.value)}
              />
            </FormField>
            <FormField label={t('platform.status')}>
              <select
                className="sp-field"
                value={status}
                onChange={(event) => setStatus(event.target.value as StatusFilter)}
              >
                <option value="all">{t('platform.status_all')}</option>
                <option value="active">{t('status.estate.active')}</option>
                <option value="inactive">{t('status.estate.inactive')}</option>
              </select>
            </FormField>
          </FilterBar>

          <p role="status" className="sr-only">
            {t('platform.result_count', { count: visible.length })}
          </p>

          {visible.length === 0 ? (
            <EmptyState
              title={t(all.length === 0 ? 'platform.empty' : 'platform.empty_filtered')}
              icon={<Building2 aria-hidden="true" />}
            />
          ) : (
            <DataPanel title={t('platform.list')} count={visible.length} flush>
              <div {...scrollRegionProps(t('platform.table_label'))}>
                <table className="sp-table sp-table--stack">
                  <thead>
                    <tr>
                      <th scope="col">{t('platform.col_estate')}</th>
                      <th scope="col">{t('platform.col_city')}</th>
                      <th scope="col">{t('platform.col_status')}</th>
                      <th scope="col">{t('platform.col_units')}</th>
                      <th scope="col">{t('platform.col_plan')}</th>
                      <th scope="col">{t('platform.col_households')}</th>
                      <th scope="col">{t('platform.col_created')}</th>
                      <th scope="col">{t('platform.col_actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((estate) => (
                      <tr key={estate.id}>
                        <td data-label={t('platform.col_estate')}>
                          <div className="min-w-0 sm:text-left">
                            <p className="font-semibold text-text">{estate.name}</p>
                            <p className="num text-xs break-all text-text-muted">{estate.slug}</p>
                          </div>
                        </td>
                        <td data-label={t('platform.col_city')}>{estate.city ?? '-'}</td>
                        <td data-label={t('platform.col_status')}>
                          <StatusBadge
                            domain="estate"
                            value={estate.isActive ? 'active' : 'inactive'}
                          />
                        </td>
                        <td data-label={t('platform.col_units')} className="num">
                          {estate.unitsCount}
                        </td>
                        <td data-label={t('platform.col_plan')} className="num">
                          {estate.maxHomes === null
                            ? t('platform.plan_unlimited')
                            : t('platform.plan_usage', {
                                used: estate.unitsCount,
                                max: estate.maxHomes,
                              })}
                        </td>
                        <td data-label={t('platform.col_households')} className="num">
                          {estate.activeHouseholdsCount}
                        </td>
                        <td data-label={t('platform.col_created')}>
                          {formatDate(estate.createdAt)}
                        </td>
                        <td data-label="">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={t('platform.invite_for', { name: estate.name })}
                              onClick={() => setInviting(inviteTarget(estate))}
                            >
                              <UserPlus className="size-4" aria-hidden="true" />
                              {t('platform.invite')}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={t('platform.plan_for', { name: estate.name })}
                              onClick={() => setPlanning(estate)}
                            >
                              {t('platform.plan_edit')}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              aria-label={t('platform.copy_link_for', { name: estate.name })}
                              onClick={() => void copyLink(estate)}
                            >
                              <Copy className="size-4" aria-hidden="true" />
                              {t('platform.copy_link')}
                            </Button>
                            <Button
                              variant={estate.isActive ? 'outline' : 'secondary'}
                              size="sm"
                              aria-label={t(
                                estate.isActive
                                  ? 'platform.deactivate_for'
                                  : 'platform.activate_for',
                                { name: estate.name },
                              )}
                              onClick={() => {
                                toggle.reset();
                                setToggling(estate);
                              }}
                            >
                              {t(estate.isActive ? 'platform.deactivate' : 'platform.activate')}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataPanel>
          )}
        </>
      ) : null}

      {creating ? (
        <CreateEstateDialog
          onClose={() => setCreating(false)}
          onInviteRequested={(estate) => {
            setCreating(false);
            setInviting(inviteTarget(estate));
          }}
        />
      ) : null}

      {planning ? <EstatePlanDialog estate={planning} onClose={() => setPlanning(null)} /> : null}

      {inviting ? <InviteAdminDialog estate={inviting} onClose={() => setInviting(null)} /> : null}

      <ConfirmDialog
        open={toggling !== null}
        onOpenChange={(open) => {
          if (!open && !toggle.isPending) setToggling(null);
        }}
        title={t(toggling?.isActive ? 'platform.deactivate_title' : 'platform.activate_title', {
          name: toggling?.name ?? '',
        })}
        description={t(toggling?.isActive ? 'platform.deactivate_body' : 'platform.activate_body')}
        variant={toggling?.isActive ? 'destructive' : 'primary'}
        confirmLabel={t(toggling?.isActive ? 'platform.deactivate' : 'platform.activate')}
        cancelLabel={t('common.cancel')}
        loading={toggle.isPending}
        onConfirm={() => {
          if (toggling) toggle.mutate({ estate: toggling });
        }}
      />
    </div>
  );
}
