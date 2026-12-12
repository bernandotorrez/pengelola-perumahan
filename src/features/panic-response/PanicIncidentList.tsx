import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
import { CircleCheck, CircleSlash, Siren } from '@/components/icons';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import type { PanicListItem } from './api';
import { usePanicHistory } from './usePanicResponse';

type PanicArea = 'admin' | 'security';

export function PanicHistoryList({ area }: { area: PanicArea }) {
  const { t } = useTranslation();
  const history = usePanicHistory();
  const incidents = history.data?.pages.flat();

  return (
    <div className="space-y-3">
      {history.isPending && <p role="status">{t('common.loading')}</p>}
      {history.error && (
        <Alert variant="danger" action={
          <Button variant="outline" onClick={() => void history.refetch()}>{t('common.retry')}</Button>
        }>
          {t(toAppError(history.error).messageKey)}
        </Alert>
      )}
      {incidents?.length === 0 && <p>{t('panicResponder.no_history')}</p>}
      {Boolean(incidents?.length) && !history.error && area === 'admin' && (
        <PanicHistoryTable incidents={incidents ?? []} />
      )}
      {Boolean(incidents?.length) && !history.error && area === 'security' && (
        <PanicIncidentList incidents={incidents ?? []} area={area} />
      )}
      {history.hasNextPage && (
        <Button variant="outline" loading={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
          {t('panicResponder.load_older')}
        </Button>
      )}
    </div>
  );
}

export function PanicIncidentList({ incidents, area }: { incidents: PanicListItem[]; area: PanicArea }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-2">
      {incidents.map((incident) => {
        const body = (
          <>
            <span className="min-w-0">
              <span className="block break-words font-semibold">
                {t(`panicResponder.types.${incident.type}`)} · {incident.unit_label}
              </span>
              <span className="block text-sm text-text-muted">
                {t('panicResponder.rt', { number: String(incident.rt_number).padStart(2, '0') })}
                {' · '}{formatDateTime(incident.triggered_at)}
              </span>
            </span>
            <StatusBadge domain="panic" value={incident.status} />
          </>
        );
        const className = 'sp-focus flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-xl border border-divider bg-surface px-4 py-3 text-text no-underline hover:bg-surface-subtle';
        return (
          <li key={incident.id}>
            {area === 'security' ? (
              <Link to="/security/panic/$id" params={{ id: incident.id }} className={className}>{body}</Link>
            ) : (
              <Link to="/admin/panic" search={{ incident: incident.id }} className={className}>{body}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const OPEN_STATUSES = new Set<PanicListItem['status']>(['active', 'acknowledged']);
const CLOSED_FALSE = new Set<PanicListItem['status']>(['false_alarm', 'cancelled']);

/** Admin view of the loaded history: KPI row plus a responsive table (the security area keeps large touch rows). */
function PanicHistoryTable({ incidents }: { incidents: PanicListItem[] }) {
  const { t } = useTranslation();
  return (
    <>
      <StatGrid>
        <StatCard label={t('panicResponder.stat_loaded')} value={incidents.length} icon={Siren} />
        <StatCard
          label={t('panicResponder.stat_open')}
          value={incidents.filter((incident) => OPEN_STATUSES.has(incident.status)).length}
          icon={Siren}
          tone="danger"
        />
        <StatCard
          label={t('panicResponder.stat_resolved')}
          value={incidents.filter((incident) => incident.status === 'resolved').length}
          icon={CircleCheck}
          tone="success"
        />
        <StatCard
          label={t('panicResponder.stat_false')}
          value={incidents.filter((incident) => CLOSED_FALSE.has(incident.status)).length}
          icon={CircleSlash}
        />
      </StatGrid>
      <DataPanel title={t('panicResponder.list_title')} count={incidents.length} flush>
        <div {...scrollRegionProps(t('panicResponder.table_label'))}>
          <table className="sp-table sp-table--stack">
            <thead>
              <tr>
                <th scope="col">{t('panicResponder.col_incident')}</th>
                <th scope="col">{t('panicResponder.col_rt')}</th>
                <th scope="col">{t('panicResponder.col_time')}</th>
                <th scope="col">{t('panicResponder.col_status')}</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((incident) => (
                <tr key={incident.id}>
                  <td data-label={t('panicResponder.col_incident')} className="min-w-0 break-words">
                    <Link
                      to="/admin/panic"
                      search={{ incident: incident.id }}
                      className="sp-focus rounded-md font-semibold text-action underline-offset-2 hover:underline"
                    >
                      {t(`panicResponder.types.${incident.type}`)} · {incident.unit_label}
                    </Link>
                  </td>
                  <td data-label={t('panicResponder.col_rt')}>
                    {t('panicResponder.rt', { number: String(incident.rt_number).padStart(2, '0') })}
                  </td>
                  <td data-label={t('panicResponder.col_time')}>{formatDateTime(incident.triggered_at)}</td>
                  <td data-label={t('panicResponder.col_status')}>
                    <StatusBadge domain="panic" value={incident.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DataPanel>
    </>
  );
}
