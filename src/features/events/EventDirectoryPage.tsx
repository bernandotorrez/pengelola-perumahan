import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { getEventTimezone, listEvents, type EventRow } from './api';
import { calendarDays, localDate, localToIso, shiftMonth } from './calendar';

const dateLabel = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const weekdays = Array.from({ length: 7 }, (_, index) => new Date(Date.UTC(2026, 0, 5 + index)));
const weekdayLong = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' });
const weekdayShort = new Intl.DateTimeFormat('id-ID', { weekday: 'short', timeZone: 'UTC' });

export function EventDirectoryPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estate = claims?.estate_id ?? '';
  const timezone = useQuery({
    queryKey: ['event-timezone', estate],
    queryFn: () => getEventTimezone(estate),
    enabled: Boolean(estate),
  });
  return (
    <div className="space-y-5">
      <PageHeader title={t('events.heading')} backTo="/" />
      {timezone.isPending && <p role="status">{t('common.loading')}</p>}
      {timezone.isError && <Alert variant="danger" title={t('events.load_error')} />}
      {timezone.data && (
        <EventCalendar
          key={estate}
          estate={estate}
          timezone={timezone.data}
          authKey={[session?.user.id, claims?.claims_version, claims?.aal]}
        />
      )}
    </div>
  );
}

function EventCalendar({
  estate,
  timezone,
  authKey,
}: {
  estate: string;
  timezone: string;
  authKey: unknown[];
}) {
  const { t } = useTranslation();
  const [now] = useState(() => new Date().toISOString());
  const today = localDate(now, timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [day, setDay] = useState<string>();
  const monthName = monthLabel.format(new Date(month + '-01T00:00:00Z'));
  const monthEvents = useQuery({
    queryKey: ['events', 'month', estate, timezone, ...authKey, month],
    queryFn: () =>
      listEvents(estate, {
        from: localToIso(month + '-01T00:00', timezone),
        before: localToIso(shiftMonth(month, 1) + '-01T00:00', timezone),
        activeOnly: true,
        limit: 500,
      }),
  });
  const upcoming = useQuery({
    queryKey: ['events', 'upcoming', estate, now, ...authKey],
    queryFn: () => listEvents(estate, { from: now, activeOnly: true, limit: 30 }),
  });
  const days = calendarDays(month);
  const eventDays = new Map<string, EventRow[]>();
  for (const event of monthEvents.data ?? []) {
    const key = localDate(event.start_at, timezone);
    eventDays.set(key, [...(eventDays.get(key) ?? []), event]);
  }

  function changeMonth(offset: number) {
    setMonth(shiftMonth(month, offset));
    setDay(undefined);
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section aria-labelledby="calendar-month">
        <Card className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Button
              className="px-3"
              variant="outline"
              onClick={() => changeMonth(-1)}
              aria-label={t('events.previous_month')}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <h2
              id="calendar-month"
              className="text-center font-semibold capitalize"
              aria-live="polite"
            >
              {monthName}
            </h2>
            <Button
              className="px-3"
              variant="outline"
              onClick={() => changeMonth(1)}
              aria-label={t('events.next_month')}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <table
            className="w-full table-fixed border-separate border-spacing-y-1 text-center"
            aria-labelledby="calendar-month"
          >
            <thead>
              <tr>
                {weekdays.map((date) => (
                  <th
                    scope="col"
                    key={date.toISOString()}
                    className="pb-1 text-xs font-semibold text-text-muted"
                  >
                    <span aria-hidden="true">{weekdayShort.format(date)}</span>
                    <span className="sr-only">{weekdayLong.format(date)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: days.length / 7 }, (_, week) => (
                <tr key={days[week * 7]}>
                  {days.slice(week * 7, (week + 1) * 7).map((date) => {
                    const count = eventDays.get(date)?.length ?? 0;
                    const dateNumber = Number(date.slice(8));
                    if (!date.startsWith(month))
                      return (
                        <td key={date} className="text-sm text-text-muted">
                          {dateNumber}
                        </td>
                      );
                    const label = dateLabel.format(new Date(date + 'T00:00:00Z'));
                    return (
                      <td key={date} className="p-0">
                        <button
                          type="button"
                          aria-label={t('events.calendar_date', { date: label, count })}
                          aria-pressed={day === date}
                          aria-current={today === date ? 'date' : undefined}
                          className="sp-focus relative mx-auto flex min-h-10 w-full max-w-12 flex-col items-center justify-center rounded-md px-0.5 text-sm tabular-nums aria-current:border aria-current:border-action aria-pressed:bg-action aria-pressed:text-on-action"
                          onClick={() => setDay(day === date ? undefined : date)}
                        >
                          {dateNumber}
                          {count > 0 && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-1 h-1 w-1 rounded-full bg-current"
                            />
                          )}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {monthEvents.isPending && <p role="status">{t('common.loading')}</p>}
          {monthEvents.isError && (
            <Alert
              variant="danger"
              title={t('events.load_error')}
              action={
                <Button variant="outline" onClick={() => void monthEvents.refetch()}>
                  {t('common.retry')}
                </Button>
              }
            />
          )}
        </Card>
      </section>
      <section aria-labelledby="events-upcoming" className="min-w-0 space-y-3">
        <h2 className="text-lg font-semibold" id="events-upcoming" aria-live="polite">
          {day ? dateLabel.format(new Date(day + 'T00:00:00Z')) : t('events.upcoming')}
        </h2>
        {(day ? monthEvents.isPending : upcoming.isPending) && (
          <p role="status">{t('common.loading')}</p>
        )}
        {!day && upcoming.isError && (
          <Alert
            variant="danger"
            title={t('events.load_error')}
            action={
              <Button variant="outline" onClick={() => void upcoming.refetch()}>
                {t('common.retry')}
              </Button>
            }
          />
        )}
        {(day ? monthEvents.isSuccess : upcoming.isSuccess) && (
          <EventList
            events={day ? (eventDays.get(day) ?? []) : (upcoming.data ?? [])}
            timezone={timezone}
          />
        )}
      </section>
    </div>
  );
}

function EventList({ events, timezone }: { events: EventRow[]; timezone: string }) {
  const { t } = useTranslation();
  const format = new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: timezone,
  });
  if (events.length === 0)
    return <EmptyState title={t('events.empty')} icon={<CalendarDays aria-hidden="true" />} />;
  return (
    <ul className="divide-y divide-divider rounded-lg border border-divider bg-surface">
      {events.map((event) => (
        <li key={event.id}>
          <Link
            to="/kegiatan/$id"
            params={{ id: event.id }}
            className="sp-focus block space-y-1 rounded-lg px-4 py-3 hover:bg-surface-subtle"
          >
            <time dateTime={event.start_at} className="text-sm text-text-muted">
              {format.format(new Date(event.start_at))}
            </time>
            <h3 className="wrap-break-word font-semibold">{event.title}</h3>
            {event.location && (
              <p className="flex items-start gap-1.5 text-sm text-text-muted">
                <MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span className="wrap-anywhere">{event.location}</span>
              </p>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
