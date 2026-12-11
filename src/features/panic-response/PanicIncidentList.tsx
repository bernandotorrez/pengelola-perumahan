import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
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
      {Boolean(incidents?.length) && !history.error && <PanicIncidentList incidents={incidents ?? []} area={area} />}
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
        const className = 'focus-ring flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-[10px] border border-divider bg-surface px-4 py-3 text-text no-underline hover:bg-surface-subtle';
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
