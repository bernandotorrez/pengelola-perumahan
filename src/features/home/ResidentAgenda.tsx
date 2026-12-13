import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { formatInTimeZone } from 'date-fns-tz';
import { id as idLocale } from 'date-fns/locale/id';
import { CalendarDays, MapPin, Vote } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { getOpenPollForMyHouse, listEventsThisWeek } from './residentDashboardApi';

interface ResidentAgendaProps {
  estateId: string;
  userId: string;
  /** Events need the `/kegiatan` page; owner-only accounts cannot open it. */
  showEvents: boolean;
  /** Voting needs a household and the `/voting` page. */
  showPoll: boolean;
}

/** Upcoming activities this week plus a banner when a poll is waiting for this house's vote. */
export function ResidentAgenda({ estateId, userId, showEvents, showPoll }: ResidentAgendaProps) {
  const { t } = useTranslation();
  const day = formatInTimeZone(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
  const events = useQuery({
    queryKey: ['home', 'events-week', estateId, userId, day],
    enabled: showEvents && Boolean(estateId && userId),
    queryFn: () => listEventsThisWeek(estateId),
  });
  const poll = useQuery({
    queryKey: ['home', 'open-poll', estateId, userId],
    enabled: showPoll && Boolean(estateId && userId),
    queryFn: () => getOpenPollForMyHouse(estateId),
    refetchInterval: 60_000,
  });

  if (!showEvents && !showPoll) return null;

  return (
    <section aria-labelledby="home-agenda" className="space-y-4">
      <h2 id="home-agenda" className="flex items-center gap-2 text-lg font-bold">
        <CalendarDays className="size-5 shrink-0 text-action" aria-hidden="true" />
        {t('residentHome.agenda.title')}
      </h2>

      {poll.data ? (
        <div className="space-y-2 rounded-2xl border border-info-solid/30 bg-info-soft p-4 text-info-text">
          <h3 className="flex items-center gap-2 text-base font-bold">
            <Vote className="size-5 shrink-0" aria-hidden="true" />
            {t('residentHome.agenda.pollTitle')}
          </h3>
          <p className="font-semibold break-words">{poll.data.title}</p>
          <p className="text-sm">
            {t('residentHome.agenda.pollCloses', { time: formatDateTime(poll.data.closes_at) })}
          </p>
          <Button asChild className="min-h-11 w-full sm:w-auto">
            <Link to="/voting">{t('residentHome.agenda.pollAction')}</Link>
          </Button>
        </div>
      ) : null}

      {showEvents ? (
        <div className="space-y-3">
          <h3 className="text-base font-bold">{t('residentHome.agenda.eventsTitle')}</h3>
          {events.isLoading ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">{t('common.loading')}</span>
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : events.isError ? (
            <Button variant="outline" className="min-h-11" onClick={() => void events.refetch()}>
              {t('residentHome.agenda.eventsRetry')}
            </Button>
          ) : events.data?.length ? (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm">
              {events.data.map((event) => (
                <li key={event.id} className="space-y-2 px-4 py-3.5">
                  <div className="space-y-0.5">
                    <p className="text-base font-semibold break-words">{event.title}</p>
                    <p className="text-sm text-text-muted">
                      <time dateTime={event.start_at}>
                        {formatInTimeZone(event.start_at, 'Asia/Jakarta', 'EEEE, d MMM · HH.mm', {
                          locale: idLocale,
                        })}
                      </time>
                    </p>
                    {event.location ? (
                      <p className="flex items-start gap-1 text-sm text-text-muted">
                        <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 break-words">{event.location}</span>
                      </p>
                    ) : null}
                  </div>
                  {event.rsvp_enabled ? (
                    <Button
                      asChild
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      aria-label={t('residentHome.agenda.rsvpFor', { title: event.title })}
                    >
                      <Link to="/kegiatan/$id" params={{ id: event.id }}>
                        {t('residentHome.agenda.rsvp')}
                      </Link>
                    </Button>
                  ) : (
                    <Button
                      asChild
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      aria-label={t('residentHome.agenda.detailFor', { title: event.title })}
                    >
                      <Link to="/kegiatan/$id" params={{ id: event.id }}>
                        {t('residentHome.agenda.detail')}
                      </Link>
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-text-muted">{t('residentHome.agenda.noEvents')}</p>
          )}
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
            <Link to="/kegiatan">{t('residentHome.agenda.allEvents')}</Link>
          </Button>
        </div>
      ) : null}
    </section>
  );
}
