import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollText, ShieldAlert } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { formatDateTime } from '@/lib/format';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import {
  EMPTY_AUDIT_FILTERS,
  getAuditFilterOptions,
  listAuditLogs,
  type AuditCursor,
  type AuditEntry,
  type AuditFilters,
} from './api';
import { SecurityAlertsPanel } from './SecurityAlertsPanel';

const ANY = 'any';
const VISIBLE_FIELDS = 6;

function ActionLabel({ action }: { action: string }) {
  const { t } = useTranslation();
  if (action.startsWith('rpc:')) {
    return (
      <span>
        {t('audit.action.rpc')} <code className="text-xs">{action.slice(4)}</code>
      </span>
    );
  }
  return <span>{t(`audit.action.${action}`, action)}</span>;
}

function ChangedFields({ fields }: { fields: string[] }) {
  const { t } = useTranslation();
  if (fields.length === 0) return <span className="text-text-muted">-</span>;
  const shown = fields.slice(0, VISIBLE_FIELDS);
  const hidden = fields.length - shown.length;
  return (
    <ul className="flex flex-wrap gap-1" aria-label={t('audit.columns.fields')}>
      {shown.map((field) => (
        <li
          key={field}
          className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-xs text-text-muted"
        >
          {field}
        </li>
      ))}
      {hidden > 0 ? (
        <li className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs text-text-muted">
          {t('audit.more_fields', { count: hidden })}
        </li>
      ) : null}
    </ul>
  );
}

function AuditRow({ entry }: { entry: AuditEntry }) {
  const { t } = useTranslation();
  return (
    <tr>
      <td data-label={t('audit.columns.time')} className="num whitespace-nowrap">
        {formatDateTime(entry.created_at)}
      </td>
      <td data-label={t('audit.columns.actor')}>{entry.actor_name ?? t('audit.unknown_actor')}</td>
      <td data-label={t('audit.columns.action')}>
        <ActionLabel action={entry.action} />
      </td>
      <td data-label={t('audit.columns.object')}>
        {entry.table_name ? (
          <>
            <p className="font-medium">{t(`audit.tables.${entry.table_name}`, entry.table_name)}</p>
            {entry.record_id ? (
              <p className="num text-xs text-text-muted" title={entry.record_id}>
                {entry.record_id.slice(0, 8)}
              </p>
            ) : null}
          </>
        ) : (
          '-'
        )}
      </td>
      <td data-label={t('audit.columns.fields')}>
        <ChangedFields fields={entry.changed_fields} />
      </td>
    </tr>
  );
}

function AuditLog() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<AuditFilters>(EMPTY_AUDIT_FILTERS);
  const optionsQuery = useQuery({
    queryKey: ['audit', 'options'],
    queryFn: getAuditFilterOptions,
    staleTime: 60_000,
  });
  const logQuery = useInfiniteQuery({
    queryKey: ['audit', 'log', filters],
    queryFn: ({ pageParam }) => listAuditLogs(filters, pageParam),
    initialPageParam: null as AuditCursor | null,
    getNextPageParam: (last) => last.nextCursor,
  });

  const options = optionsQuery.data;
  const rows = logQuery.data?.pages.flatMap((page) => page.rows) ?? [];
  const rangeInvalid =
    filters.fromDate !== '' && filters.toDate !== '' && filters.fromDate > filters.toDate;
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(EMPTY_AUDIT_FILTERS);

  function setFilter(patch: Partial<AuditFilters>) {
    setFilters((prev) => ({ ...prev, ...patch }));
  }

  const select = (value: string) => (value === '' ? ANY : value);
  const unselect = (value: string) => (value === ANY ? '' : value);

  return (
    <div className="space-y-4">
      <FilterBar
        label={t('audit.filters.label')}
        actions={
          hasFilters ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFilters(EMPTY_AUDIT_FILTERS)}
            >
              {t('audit.filters.reset')}
            </Button>
          ) : null
        }
      >
        <Select
          value={select(filters.actorId)}
          onValueChange={(v) => setFilter({ actorId: unselect(v) })}
        >
          <SelectTrigger aria-label={t('audit.filters.actor')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{t('audit.filters.any_actor')}</SelectItem>
            {(options?.actors ?? []).map((actor) => (
              <SelectItem key={actor.id} value={actor.id}>
                {actor.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={select(filters.table)}
          onValueChange={(v) => setFilter({ table: unselect(v) })}
        >
          <SelectTrigger aria-label={t('audit.filters.table')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{t('audit.filters.any_table')}</SelectItem>
            {(options?.tables ?? []).map((table) => (
              <SelectItem key={table} value={table}>
                {t(`audit.tables.${table}`, table)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={select(filters.action)}
          onValueChange={(v) => setFilter({ action: unselect(v) })}
        >
          <SelectTrigger aria-label={t('audit.filters.action')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{t('audit.filters.any_action')}</SelectItem>
            {(options?.actions ?? []).map((action) => (
              <SelectItem key={action} value={action}>
                {action.startsWith('rpc:')
                  ? `${t('audit.action.rpc')} ${action.slice(4)}`
                  : t(`audit.action.${action}`, action)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FormField label={t('audit.filters.from')}>
          <Input
            type="date"
            value={filters.fromDate}
            onChange={(e) => setFilter({ fromDate: e.target.value })}
          />
        </FormField>
        <FormField
          label={t('audit.filters.to')}
          error={rangeInvalid ? t('audit.filters.range_invalid') : undefined}
        >
          <Input
            type="date"
            value={filters.toDate}
            onChange={(e) => setFilter({ toDate: e.target.value })}
          />
        </FormField>
      </FilterBar>

      {logQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : logQuery.isError ? (
        <Alert
          variant="danger"
          title={t('audit.load_failed')}
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void logQuery.refetch()}
            >
              {t('common.retry')}
            </Button>
          }
        >
          {t('errors.unknown')}
        </Alert>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="size-6" aria-hidden="true" />}
          title={t('audit.empty_title')}
          description={t('audit.empty_description')}
        />
      ) : (
        <DataPanel
          title={t('audit.log_title')}
          description={t('audit.log_description')}
          count={rows.length}
          flush
        >
          <div {...scrollRegionProps('Tabel log audit')}>
            <table className="sp-table sp-table--stack">
              <thead>
                <tr>
                  <th scope="col">{t('audit.columns.time')}</th>
                  <th scope="col">{t('audit.columns.actor')}</th>
                  <th scope="col">{t('audit.columns.action')}</th>
                  <th scope="col">{t('audit.columns.object')}</th>
                  <th scope="col">{t('audit.columns.fields')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <AuditRow key={entry.id} entry={entry} />
                ))}
              </tbody>
            </table>
          </div>
          {logQuery.hasNextPage ? (
            <div className="border-t border-divider p-3 text-center">
              <Button
                type="button"
                variant="outline"
                loading={logQuery.isFetchingNextPage}
                onClick={() => void logQuery.fetchNextPage()}
              >
                {t('audit.load_more')}
              </Button>
            </div>
          ) : null}
        </DataPanel>
      )}
    </div>
  );
}

export function AuditPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const canViewLog = hasAnyRole(claims, ['super_admin', 'ketua_rw']);
  const canViewAlerts = hasRole(claims, 'super_admin');

  return (
    <div className="space-y-6">
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />
      {canViewLog ? (
        <>
          {canViewAlerts ? <SecurityAlertsPanel /> : null}
          <AuditLog />
        </>
      ) : (
        <EmptyState
          icon={<ShieldAlert className="size-6" aria-hidden="true" />}
          title={t('audit.forbidden_title')}
          description={t('audit.forbidden_description')}
        />
      )}
    </div>
  );
}
