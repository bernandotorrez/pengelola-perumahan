import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeMarkdown } from '@/components/common/SafeMarkdown';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { ClubBadge } from '@/features/clubs/ClubBadge';
import { MeetingAttachments } from '@/features/meetings/MeetingAttachments';
import {
  getEvent,
  getEventRsvp,
  getEventTimezone,
  getPosterUrl,
  setEventRsvp,
  type EventRow,
  type RsvpStatus,
} from './api';
import { downloadEventCalendar } from './calendar';

const RSVP_OPTIONS: RsvpStatus[] = ['yes', 'no', 'maybe'];

export function EventDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estate = claims?.estate_id ?? '';
  const user = session?.user.id ?? '';
  const key = [claims?.claims_version, claims?.aal];
  const event = useQuery({
    queryKey: ['events', 'detail', estate, user, ...key, id],
    queryFn: () => getEvent(estate, id),
    enabled: Boolean(estate),
  });
  const zone = useQuery({
    queryKey: ['event-timezone', estate],
    queryFn: () => getEventTimezone(estate),
    enabled: Boolean(estate),
  });

  if (event.isPending || zone.isPending) return <p role="status">{t('common.loading')}</p>;
  if (event.isError || zone.isError)
    return <Alert variant="danger" title={t('events.load_error')} />;
  if (!event.data)
    return (
      <div className="space-y-4">
        <PageHeader title={t('events.heading')} backTo="/kegiatan" />
        <Alert title={t('events.not_found')} />
      </div>
    );

  return <EventContent event={event.data} timezone={zone.data} user={user} authKey={key} />;
}

function EventContent({
  event,
  timezone,
  user,
  authKey,
}: {
  event: EventRow;
  timezone: string;
  user: string;
  authKey: unknown[];
}) {
  const { t } = useTranslation();
  const poster = useQuery({
    queryKey: ['events', 'poster', event.estate_id, user, ...authKey, event.poster_path],
    enabled: Boolean(event.poster_path),
    queryFn: () => getPosterUrl(event.poster_path ?? ''),
    staleTime: 240_000,
  });
  const format = new Intl.DateTimeFormat('id-ID', {
    timeZone: timezone,
    dateStyle: 'long',
    timeStyle: 'short',
  });
  const agenda = Array.isArray(event.agenda)
    ? event.agenda.flatMap((item) =>
        item && typeof item === 'object' && !Array.isArray(item) && typeof item.title === 'string'
          ? [item.title]
          : [],
      )
    : [];
  return (
    <div className="space-y-4">
      <PageHeader title={event.title} backTo="/kegiatan" />
      <ClubBadge clubId={event.club_id} />
      {event.status === 'cancelled' && (
        <Alert variant="danger" title={t('events.cancelled')}>
          {event.cancel_reason === 'series_rescheduled'
            ? t('events.series_rescheduled')
            : event.cancel_reason}
        </Alert>
      )}
      <Card className="space-y-4">
        {poster.data && (
          <img
            src={poster.data}
            alt={t('events.poster_alt', { title: event.title })}
            className="max-h-96 max-w-full rounded-md object-contain"
          />
        )}
        {poster.isError && (
          <p role="status" className="text-sm text-text-muted">
            {t('events.poster_unavailable')}
          </p>
        )}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold">{t('events.start')}</dt>
            <dd>
              <time dateTime={event.start_at}>{format.format(new Date(event.start_at))}</time>
            </dd>
          </div>
          <div>
            <dt className="font-semibold">{t('events.end')}</dt>
            <dd>
              <time dateTime={event.end_at}>{format.format(new Date(event.end_at))}</time>
            </dd>
          </div>
          {event.location && (
            <div>
              <dt className="font-semibold">{t('events.location')}</dt>
              <dd className="wrap-anywhere">{event.location}</dd>
            </div>
          )}
          {event.online_url && (
            <div>
              <dt className="font-semibold">{t('events.online_url')}</dt>
              <dd className="wrap-anywhere">
                <a
                  className="sp-focus underline"
                  href={event.online_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {event.online_url}
                </a>
              </dd>
            </div>
          )}
        </dl>
        {event.description_md && <SafeMarkdown content={event.description_md} />}
        {agenda.length > 0 && (
          <section aria-labelledby="event-agenda">
            <h2 className="font-semibold" id="event-agenda">
              {t('events.agenda')}
            </h2>
            <ol className="list-decimal space-y-1 pl-5">
              {agenda.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ol>
          </section>
        )}
        {event.kind === 'board_meeting' && <MeetingAttachments event={event} />}
        {event.status === 'scheduled' && (
          <Button variant="outline" onClick={() => downloadEventCalendar(event)}>
            <CalendarPlus aria-hidden="true" />
            {t('events.download_ics')}
          </Button>
        )}
      </Card>
      {event.rsvp_enabled && <EventRsvp event={event} user={user} authKey={authKey} />}
    </div>
  );
}

function EventRsvp({
  event,
  user,
  authKey,
}: {
  event: EventRow;
  user: string;
  authKey: unknown[];
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const key = ['events', 'rsvp', event.estate_id, user, ...authKey, event.id];
  const [now] = useState(Date.now);
  const rsvp = useQuery({
    queryKey: key,
    queryFn: () => getEventRsvp(event.estate_id, event.id, user),
    enabled: Boolean(user),
  });
  const current = rsvp.data?.own?.rsvp;
  const saved = useMutation({
    mutationFn: (value: RsvpStatus) => setEventRsvp(event.id, value),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const canRespond =
    event.status === 'scheduled' &&
    new Date(event.start_at).getTime() > now &&
    (event.kind === 'community_activity' || rsvp.data?.own?.invited);
  const full = event.capacity !== null && (rsvp.data?.count ?? 0) >= event.capacity;
  const errorCode = saved.error && 'message' in saved.error ? saved.error.message : '';
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t('events.rsvp_heading')}</h2>
      <p role="status" className="text-sm text-text-muted">
        {event.capacity !== null &&
          rsvp.data &&
          t('events.attendees_count', { count: rsvp.data.count, capacity: event.capacity })}
        {full && ' ' + t('events.full')}
      </p>
      {rsvp.isPending && <p role="status">{t('common.loading')}</p>}
      {rsvp.isError && <Alert variant="danger" title={t('events.load_error')} />}
      {!canRespond && current && (
        <p>{t('events.rsvp_current', { status: t('events.response.' + current) })}</p>
      )}
      {canRespond && !rsvp.isPending && !rsvp.isError && (
        <div className="flex flex-wrap gap-2" aria-label={t('events.rsvp_heading')} role="group">
          {RSVP_OPTIONS.map((value) => (
            <Button
              key={value}
              variant={current === value ? 'primary' : 'outline'}
              aria-pressed={current === value}
              disabled={saved.isPending || (value === 'yes' && full && current !== value)}
              onClick={() => saved.mutate(value)}
            >
              {t('events.response.' + value)}
            </Button>
          ))}
        </div>
      )}
      {saved.isError && (
        <Alert
          variant="danger"
          title={t(errorCode === 'event_full' ? 'events.full' : 'events.rsvp_error')}
        />
      )}
    </Card>
  );
}
