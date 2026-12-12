import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { useVisitorLogsRealtime } from './useVisitorLogsRealtime';
import { decideVisitorAsHost, decideVisitorAsSecurity, listVisitorRequests, type VisitorRequest } from './visitorWalkInApi';

type Viewer = 'resident' | 'security';

export function VisitorRequestsPanel({ viewer, requestId }: { viewer: Viewer; requestId?: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id;
  const units = viewer === 'resident' ? claims?.occupied_unit_ids ?? [] : null;
  const allowed = viewer === 'resident' ? Boolean(units?.length) : hasAnyRole(claims, ['security', 'koordinator_security']);
  const query = useQuery({
    queryKey: ['visitor-requests', estateId, userId, units, requestId],
    queryFn: () => listVisitorRequests(estateId, units, requestId),
    enabled: Boolean(estateId && allowed),
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
  });
  useVisitorLogsRealtime(allowed ? estateId : '', userId);

  if (!allowed || (viewer === 'resident' && !requestId && !query.data?.length && !query.error)) return null;
  return (
    <Card className="space-y-3">
      <h2 className="font-bold">{t('visitor_walk_in.requests')}</h2>
      {query.isPending && <p role="status">{t('common.loading')}</p>}
      {query.error && <Alert variant="danger">{t(toAppError(query.error).messageKey)}</Alert>}
      {query.data?.length === 0 && <p>{t('visitor_walk_in.empty')}</p>}
      <ul className="space-y-3">
        {query.data?.map((entry) => <VisitorRequestItem key={entry.id} entry={entry} viewer={viewer} />)}
      </ul>
    </Card>
  );
}

function VisitorRequestItem({ entry, viewer }: { entry: VisitorRequest; viewer: Viewer }) {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const [now, setNow] = useState(Date.now);
  const [note, setNote] = useState('');
  const queryClient = useQueryClient();
  const pending = entry.status === 'awaiting_host';
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [pending]);
  const remaining = entry.decision_deadline_at ? Math.max(0, Math.ceil((Date.parse(entry.decision_deadline_at) - now) / 1_000)) : 0;

  const decide = useMutation({
    mutationFn: (allow: boolean) => viewer === 'resident'
      ? decideVisitorAsHost(entry.id, allow)
      : decideVisitorAsSecurity(entry.id, allow, note),
    onSuccess() {
      void queryClient.invalidateQueries({ queryKey: ['visitor-requests', estateId] });
      void queryClient.invalidateQueries({ queryKey: ['visitors-inside', estateId] });
    },
  });
  const canDecide = pending && (viewer === 'resident' ? remaining > 0 : remaining === 0 && hasRole(claims, 'security'));
  const noteMissing = viewer === 'security' && !note.trim();
  return (
    <li className="space-y-2 border-t border-divider pt-3">
      <h3 className="break-words font-semibold">{entry.visitor_name ?? t('visitor_gate.unnamed')}</h3>
      <p className="text-sm text-text-muted">
        {entry.units?.label} · {t(`visitors.types.${entry.visitor_type}`)}
      </p>
      {entry.purpose && <p className="break-words">{entry.purpose}</p>}
      {entry.vehicle_plate && <p className="text-sm">{entry.vehicle_plate}</p>}
      {viewer === 'security' && entry.visitor_watchlist?.reason && (
        <Alert variant="warning" title={t('visitor_gate.watchlist')}>{entry.visitor_watchlist.reason}</Alert>
      )}
      <p className="text-sm font-semibold" aria-live="polite">
        {t(`visitor_walk_in.status.${entry.status}`)}
        {entry.host_decision === 'security_decided' && ` · ${t('visitor_walk_in.security_decided')}`}
      </p>
      {pending && <p className="text-sm">{remaining
        ? t('visitor_walk_in.seconds_left', { count: remaining }) : t('visitor_walk_in.timeout')}</p>}
      {decide.error && <Alert variant="danger">{t(toAppError(decide.error).messageKey)}</Alert>}
      {canDecide && (
        <div className="space-y-2">
          {viewer === 'security' && (
            <FormField label={t('visitor_walk_in.decision_note')} required>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} disabled={decide.isPending} />
            </FormField>
          )}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-14" disabled={decide.isPending || noteMissing} onClick={() => decide.mutate(true)}>
              {t('visitor_walk_in.allow')}
            </Button>
            <Button variant="outline" className="min-h-14" disabled={decide.isPending || noteMissing} onClick={() => decide.mutate(false)}>
              {t('visitor_walk_in.deny')}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
