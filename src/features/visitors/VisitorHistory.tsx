import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import { readVisitorHistory } from './visitorHistoryApi';

export function VisitorHistory({ resident = false }: { resident?: boolean }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const unitIds = resident ? claims?.occupied_unit_ids ?? [] : null;
  const allowed = resident ? Boolean(unitIds?.length)
    : hasAnyRole(claims, ['security', 'koordinator_security', 'super_admin', 'ketua_rw', 'ketua_rt']);
  const roster = useInfiniteQuery({
    queryKey: ['visitor-history', estateId, session?.user.id, unitIds],
    initialPageParam: null as Parameters<typeof readVisitorHistory>[2],
    queryFn: ({ pageParam }) => readVisitorHistory(estateId, unitIds, pageParam),
    getNextPageParam: (page) => page.next,
    enabled: Boolean(estateId && allowed),
  });

  if (!allowed) return null;
  const rows = roster.data?.pages.flatMap((page) => page.rows) ?? [];
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('visitor_history.title')}</h2>
      {roster.isPending && <p role="status">{t('common.loading')}</p>}
      {roster.error && <Alert variant="danger">{t(toAppError(roster.error).messageKey)}</Alert>}
      {roster.isSuccess && !rows.length && <p>{t('visitor_history.empty')}</p>}
      <ul className="divide-y divide-divider" aria-label={t('visitor_history.title')}>
        {rows.map((row) => (
          <li key={row.id} className="space-y-1 py-3">
            <p className="break-words font-semibold">
              {row.anonymized_at ? t('visitor_history.anonymous')
                : row.visitor_name || t(`visitors.types.${row.visitor_type}`)}
            </p>
            <p className="text-sm text-text-muted">
              {row.units?.label && `${row.units.label} · `}{t(`visitor_walk_in.status.${row.status}`)}
            </p>
            <p className="text-sm">{formatDateTime(row.check_in_at ?? row.created_at)}
              {row.check_out_at && ` – ${formatDateTime(row.check_out_at)}`}
            </p>
          </li>
        ))}
      </ul>
      {roster.hasNextPage && <Button variant="outline" loading={roster.isFetchingNextPage}
        onClick={() => void roster.fetchNextPage()}>{t('visitors.load_more')}</Button>}
    </Card>
  );
}
