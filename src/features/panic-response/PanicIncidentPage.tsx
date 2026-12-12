import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Phone } from '@/components/icons';
import { useEffect, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import {
  markPanicSeen,
  PANIC_MAP_URL_TTL,
  readPanicMapUrl,
  updatePanicIncident,
  type PanicAction,
  type PanicIncident,
} from './api';
import { usePanicIncident, usePanicRealtime, usePanicScope } from './usePanicResponse';

export function PanicIncidentPage({ id, area }: { id: string; area: 'admin' | 'security' }) {
  const { t } = useTranslation();
  const query = usePanicIncident(id);
  const seenId = query.data?.id;
  usePanicRealtime();

  useEffect(() => {
    if (area === 'security' && seenId) void markPanicSeen(seenId).catch(() => {});
  }, [area, seenId]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('panicResponder.detail')}
        backTo={area === 'admin' ? '/admin/panic' : '/security'}
      />
      {query.isPending && <p role="status">{t('common.loading')}</p>}
      {query.error && (
        <Alert variant="danger" action={
          <Button variant="outline" onClick={() => void query.refetch()}>{t('common.retry')}</Button>
        }>
          {t(toAppError(query.error).messageKey)}
        </Alert>
      )}
      {query.data && !query.error && (
        <>
          <PanicIncidentSummary incident={query.data} />
          <PanicResponseActions key={id} incident={query.data} />
        </>
      )}
    </div>
  );
}

function getDialNumber(phone: string | null) {
  const normalized = phone?.replace(/[\s()-]/g, '') ?? '';
  if (!/^\+?\d{3,15}$/.test(normalized)) return '';
  return normalized.startsWith('62') ? `+${normalized}` : normalized;
}

function PanicIncidentSummary({ incident }: { incident: PanicIncident }) {
  const { t } = useTranslation();
  const phone = getDialNumber(incident.reporter_phone);

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{t(`panicResponder.types.${incident.type}`)}</h2>
        <div aria-live="assertive" aria-atomic="true">
          <StatusBadge domain="panic" value={incident.status} />
          {incident.acknowledged_by_name && (
            <p className="mt-1 text-sm">{t('panicResponder.assigned_to', { name: incident.acknowledged_by_name })}</p>
          )}
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Fact label={t('panicResponder.location')}>
          {t('panicResponder.location_value', {
            unit: incident.unit_label,
            block: incident.block_code,
            rt: String(incident.rt_number).padStart(2, '0'),
          })}
        </Fact>
        <Fact label={t('panicResponder.reported_at')}>{formatDateTime(incident.triggered_at)}</Fact>
        {incident.reporter_name && (
          <Fact label={t('panicResponder.reporter')}>{incident.reporter_name}</Fact>
        )}
        {phone && (
          <Fact label={t('panicResponder.contact')}>
            <Button asChild variant="outline" className="mt-1 min-h-14 max-w-full">
              <a href={`tel:${phone}`}>
                <Phone className="size-4 shrink-0" aria-hidden="true" />
                {t('panicResponder.call_reporter', { phone })}
              </a>
            </Button>
          </Fact>
        )}
        {incident.lat !== null && incident.lng !== null && (
          <Fact label={t('panicResponder.coordinates')}>
            {t('panicResponder.coordinates_value', { lat: incident.lat, lng: incident.lng })}
          </Fact>
        )}
        {incident.acknowledged_at && (
          <Fact label={t('panicResponder.acknowledged_at')}>{formatDateTime(incident.acknowledged_at)}</Fact>
        )}
        {incident.resolved_at && (
          <Fact label={t('panicResponder.resolved_at')}>{formatDateTime(incident.resolved_at)}</Fact>
        )}
        {incident.cancelled_at && (
          <Fact label={t('panicResponder.cancelled_at')}>{formatDateTime(incident.cancelled_at)}</Fact>
        )}
        {incident.resolution_note && (
          <Fact label={t('panicResponder.resolution_note')}>{incident.resolution_note}</Fact>
        )}
        {incident.cancel_reason && (
          <Fact label={t('panicResponder.cancellation_reason')}>{incident.cancel_reason}</Fact>
        )}
      </dl>
      <PanicBlockMap incident={incident} />
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="break-words font-medium">{children}</dd>
    </div>
  );
}

function PanicBlockMap({ incident }: { incident: PanicIncident }) {
  const { t } = useTranslation();
  const { key } = usePanicScope();
  const path = incident.map_image_path;
  const map = useQuery({
    queryKey: [...key, 'map', incident.id, path],
    queryFn: () => readPanicMapUrl(path ?? ''),
    enabled: Boolean(path),
    staleTime: (PANIC_MAP_URL_TTL - 60) * 1_000,
  });
  if (!path) return null;
  if (map.isPending) return <p role="status">{t('panicResponder.loading_map')}</p>;
  if (!map.data) return <p className="text-sm text-text-muted">{t('panicResponder.map_unavailable')}</p>;

  const x = incident.map_x;
  const y = incident.map_y;
  const hasMarker = x !== null && y !== null && x >= 0 && x <= 100 && y >= 0 && y <= 100;
  return (
    <figure className="space-y-2">
      <div className="relative inline-block max-w-full">
        <img
          src={map.data}
          alt={t('panicResponder.map_alt', { block: incident.block_code })}
          className="block max-w-full rounded-xl"
        />
        {hasMarker && (
          <MapPin
            aria-hidden="true"
            className="absolute size-7 -translate-x-1/2 -translate-y-full fill-white text-panic"
            style={{ left: `${x}%`, top: `${y}%` }}
          />
        )}
      </div>
      <figcaption className="text-sm text-text-muted">
        {t(hasMarker ? 'panicResponder.map_marked' : 'panicResponder.map_no_marker', {
          unit: incident.unit_label,
        })}
      </figcaption>
    </figure>
  );
}

function PanicResponseActions({ incident }: { incident: PanicIncident }) {
  const { t } = useTranslation();
  const { estateId } = usePanicScope();
  const client = useQueryClient();
  const action = useMutation({
    mutationFn: (input: PanicAction) => updatePanicIncident(incident.id, input),
    onSettled: () => client.invalidateQueries({ queryKey: ['panic-response', estateId] }),
  });

  function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null;
    const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
    const outcome = submitter instanceof HTMLButtonElement && submitter.value === 'false_alarm' ? 'false_alarm' : 'resolved';
    if (note) action.mutate({ kind: 'resolve', outcome, note });
  }

  if (!(incident.can_acknowledge || incident.can_help || incident.can_resolve || action.isSuccess || action.isError)) return null;
  return (
    <Card className="space-y-4">
      {(incident.can_acknowledge || incident.can_help || incident.can_resolve) && (
        <h2 className="text-lg font-bold">{t('panicResponder.actions')}</h2>
      )}
      {action.error && <Alert variant="danger">{t(toAppError(action.error).messageKey)}</Alert>}
      {action.isSuccess && action.variables.kind === 'help' && (
        <p role="status">{t('panicResponder.help_recorded')}</p>
      )}
      {(incident.can_acknowledge || incident.can_help) && (
        <div className="flex flex-wrap gap-2">
          {incident.can_acknowledge && (
            <Button className="min-h-16 w-full sm:w-auto" loading={action.isPending}
              onClick={() => action.mutate({ kind: 'acknowledge' })}>
              {t('panicResponder.acknowledge')}
            </Button>
          )}
          {incident.can_help && (
            <Button variant="outline" className="min-h-14 w-full sm:w-auto"
              disabled={action.isPending || (action.isSuccess && action.variables.kind === 'help')}
              onClick={() => action.mutate({ kind: 'help' })}>
              {t('panicResponder.help')}
            </Button>
          )}
        </div>
      )}
      {incident.can_resolve && (
        <form className="space-y-3" onSubmit={resolve}>
          <FormField label={t('panicResponder.resolution_note')} required>
            <Textarea name="note" required onChange={(event) => {
              event.currentTarget.setCustomValidity(event.currentTarget.value.trim() ? '' : t('panicResponder.note_required'));
            }} />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" value="resolved" className="min-h-14" loading={action.isPending}>
              {t('panicResponder.resolve')}
            </Button>
            {incident.status === 'acknowledged' && (
              <Button type="submit" value="false_alarm" className="min-h-14" variant="outline" disabled={action.isPending}>
                {t('panicResponder.false_alarm')}
              </Button>
            )}
          </div>
        </form>
      )}
    </Card>
  );
}
