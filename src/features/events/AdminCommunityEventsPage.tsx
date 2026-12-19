import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CalendarDays, CircleSlash, Plus, Repeat } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { ClubBadge, useClubs } from '@/features/clubs/ClubBadge';
import { CommunityEventForm } from './CommunityEventForm';
import {
  cancelEvent,
  getEventTimezone,
  listEventRts,
  listEvents,
  listEventSeries,
  stopEventSeries,
  type EventRow,
  type EventSeriesRow,
} from './api';

type Editor = { event?: EventRow; series?: EventSeriesRow };

export function AdminCommunityEventsPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const client = useQueryClient();
  const estate = claims?.estate_id ?? '';
  const user = session?.user.id ?? '';
  const authKey = [user, claims?.claims_version, claims?.aal];
  const mayTargetAll = hasAnyRole(claims, ['sekretaris', 'ketua_rw', 'super_admin']);
  const mayCreate =
    mayTargetAll || (hasRole(claims, 'ketua_rt') && Boolean(claims?.rt_scopes.length));
  const clubs = useClubs();
  const [editor, setEditor] = useState<Editor>();
  const [cancelling, setCancelling] = useState<{ event?: EventRow; series?: EventSeriesRow }>();
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState(false);
  const [now] = useState(() => new Date().toISOString());
  const events = useQuery({
    queryKey: ['events', 'admin', estate, now, ...authKey, history],
    queryFn: () => listEvents(estate, history ? {} : { activeOnly: true, from: now }),
    enabled: Boolean(estate),
  });
  const series = useQuery({
    queryKey: ['events', 'series', estate, ...authKey],
    queryFn: () => listEventSeries(estate),
    enabled: Boolean(estate),
  });
  const zone = useQuery({
    queryKey: ['event-timezone', estate],
    queryFn: () => getEventTimezone(estate),
    enabled: Boolean(estate),
  });
  const rts = useQuery({
    queryKey: ['events', 'rts', estate, ...authKey],
    queryFn: () => listEventRts(estate),
    enabled: Boolean(estate) && mayCreate,
  });
  const dismiss = useMutation({
    mutationFn: () =>
      cancelling?.event
        ? cancelEvent(estate, cancelling.event.id, reason.trim())
        : cancelling?.series
          ? stopEventSeries(estate, cancelling.series.id)
          : Promise.resolve(),
    onSuccess: async () => {
      setCancelling(undefined);
      await client.invalidateQueries({ queryKey: ['events'] });
    },
  });

  function mayEdit(row: EventRow | EventSeriesRow) {
    if (!mayCreate || (row.created_by !== user && !hasRole(claims, 'sekretaris'))) return false;
    return (
      mayTargetAll ||
      (row.audience_type === 'rts' &&
        row.audience_rt_ids.every((rt) => claims?.rt_scopes.includes(rt)))
    );
  }

  function openCancel(row: { event: EventRow } | { series: EventSeriesRow }) {
    dismiss.reset();
    setReason('');
    setCancelling(row);
  }

  const format =
    zone.data &&
    new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: zone.data,
    });
  return (
    <div className="space-y-5">
      <PageHeader
        title={t('events.admin_heading')}
        actions={
          mayCreate && (
            <Button onClick={() => setEditor({})} disabled={!rts.isSuccess || !zone.isSuccess}>
              <Plus aria-hidden="true" />
              {t('events.create')}
            </Button>
          )
        }
      />
      {(events.isPending || series.isPending || zone.isPending) && (
        <p role="status">{t('common.loading')}</p>
      )}
      {(events.isError || series.isError || zone.isError || rts.isError) && (
        <Alert variant="danger" title={t('events.load_error')} />
      )}
      {events.isSuccess && series.isSuccess && (
        <StatGrid className="xl:grid-cols-3">
          <StatCard
            label={t('events.stat_scheduled')}
            value={events.data.filter((event) => event.status === 'scheduled').length}
            icon={CalendarDays}
            tone="info"
          />
          <StatCard
            label={t('events.stat_cancelled')}
            value={events.data.filter((event) => event.status === 'cancelled').length}
            icon={CircleSlash}
          />
          <StatCard
            label={t('events.stat_series')}
            value={series.data.filter((row) => row.is_active).length}
            icon={Repeat}
            tone="success"
          />
        </StatGrid>
      )}
      {events.isSuccess && (
        <DataPanel
          title={history ? t('events.history') : t('events.upcoming')}
          count={events.data.length}
          flush={events.data.length > 0}
          actions={
            <Button variant="outline" aria-pressed={history} onClick={() => setHistory(!history)}>
              {t('events.history')}
            </Button>
          }
        >
          {events.data.length === 0 && (
            <EmptyState title={t('events.empty')} icon={<CalendarDays aria-hidden="true" />} />
          )}
          {events.data.length > 0 && (
            <div {...scrollRegionProps(t('events.table_label'))}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('events.col_event')}</th>
                    <th scope="col">{t('events.col_time')}</th>
                    <th scope="col">{t('events.col_status')}</th>
                    <th scope="col">{t('events.col_actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {events.data.map((event) => (
                    <tr key={event.id}>
                      <td data-label={t('events.col_event')} className="min-w-0">
                        <Link
                          className="sp-focus wrap-anywhere font-semibold underline"
                          to="/kegiatan/$id"
                          params={{ id: event.id }}
                        >
                          {event.title}
                        </Link>
                        <ClubBadge clubId={event.club_id} className="ml-2" />
                      </td>
                      <td data-label={t('events.col_time')}>
                        {format ? (
                          <time dateTime={event.start_at} className="text-sm text-text-muted">
                            {format.format(new Date(event.start_at))}
                          </time>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td data-label={t('events.col_status')} className="text-sm text-text-muted">
                        {event.status === 'cancelled'
                          ? t('events.cancelled')
                          : t('events.status_scheduled')}
                      </td>
                      <td data-label={t('events.col_actions')}>
                        {event.status === 'scheduled' && mayEdit(event) ? (
                          <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                            <Button
                              variant="outline"
                              onClick={() => setEditor({ event })}
                              aria-label={t('events.edit_named', { title: event.title })}
                            >
                              {t('events.edit')}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => openCancel({ event })}
                              aria-label={t('events.cancel_named', { title: event.title })}
                            >
                              {t('events.cancel')}
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DataPanel>
      )}
      {series.isSuccess && (
        <DataPanel
          title={t('events.series')}
          count={series.data.length}
          flush={series.data.length > 0}
        >
          {series.data.length === 0 && <p className="text-text-muted">{t('events.no_series')}</p>}
          {series.data.length > 0 && (
            <div {...scrollRegionProps(t('events.series_table_label'))}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('events.col_series')}</th>
                    <th scope="col">{t('events.col_schedule')}</th>
                    <th scope="col">{t('events.col_status')}</th>
                    <th scope="col">{t('events.col_actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {series.data.map((row) => (
                    <tr key={row.id}>
                      <td data-label={t('events.col_series')} className="min-w-0">
                        <span className="wrap-anywhere font-semibold">{row.title}</span>
                        <ClubBadge clubId={row.club_id} className="ml-2" />
                      </td>
                      <td data-label={t('events.col_schedule')} className="text-sm text-text-muted">
                        {t('events.frequency.' + row.frequency)} · {row.start_time.slice(0, 5)}
                      </td>
                      <td data-label={t('events.col_status')} className="text-sm text-text-muted">
                        {row.is_active ? t('events.series_active') : t('events.series_stopped')}
                      </td>
                      <td data-label={t('events.col_actions')}>
                        {row.is_active && mayEdit(row) ? (
                          <div className="flex flex-wrap justify-end gap-2 md:justify-start">
                            <Button
                              variant="outline"
                              onClick={() => setEditor({ series: row })}
                              aria-label={t('events.edit_named', { title: row.title })}
                            >
                              {t('events.edit')}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => openCancel({ series: row })}
                              aria-label={t('events.stop_named', { title: row.title })}
                            >
                              {t('events.stop')}
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DataPanel>
      )}
      <Dialog
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(undefined);
        }}
      >
        <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t(editor?.event || editor?.series ? 'events.edit' : 'events.create')}
            </DialogTitle>
            <DialogDescription>{t('events.editor_description')}</DialogDescription>
          </DialogHeader>
          {editor && zone.data && rts.data && (
            <CommunityEventForm
              estate={estate}
              timezone={zone.data}
              event={editor.event}
              series={editor.series}
              rts={rts.data.filter((rt) => mayTargetAll || claims?.rt_scopes.includes(rt.id))}
              clubs={mayTargetAll ? (clubs.data ?? []).filter((club) => club.is_active) : []}
              mayTargetAll={mayTargetAll}
              onClose={() => setEditor(undefined)}
              onSuccess={() => {
                setEditor(undefined);
                void client.invalidateQueries({ queryKey: ['events'] });
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(cancelling)}
        onOpenChange={(open) => {
          if (!open && !dismiss.isPending) setCancelling(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(cancelling?.event ? 'events.cancel' : 'events.stop')}</DialogTitle>
            <DialogDescription>
              {t(cancelling?.event ? 'events.cancel_description' : 'events.stop_description', {
                title: cancelling?.event?.title ?? cancelling?.series?.title,
              })}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              dismiss.mutate();
            }}
          >
            {cancelling?.event && (
              <div className="space-y-1">
                <label htmlFor="event-cancel-reason">{t('events.cancel_reason')}</label>
                <Input
                  id="event-cancel-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  maxLength={250}
                />
              </div>
            )}
            {dismiss.isError && <Alert variant="danger" title={t('events.save_error')} />}
            <Button
              type="submit"
              variant="destructive"
              loading={dismiss.isPending}
              loadingText={t('common.loading')}
              disabled={Boolean(cancelling?.event && !reason.trim())}
            >
              {t(cancelling?.event ? 'events.cancel' : 'events.stop')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
