import { useMutation } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  COMMUNITY_CATEGORIES,
  POSTER_MAX_BYTES,
  POSTER_TYPES,
  saveEvent,
  saveSeries,
  type EventCategory,
  type EventRow,
  type EventSeriesRow,
  type SeriesFrequency,
} from './api';
import { localDate, localDateTime, localToIso } from './calendar';

const SERIES_FREQUENCIES = [
  'weekly',
  'monthly_by_date',
  'monthly_by_weekday',
] satisfies SeriesFrequency[];
const WEEKDAYS = Array.from({ length: 7 }, (_, index) => index + 1);
const weekdayLabel = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'UTC' });

type Props = {
  estate: string;
  timezone: string;
  event?: EventRow;
  series?: EventSeriesRow;
  rts: { id: string; number: number }[];
  /** Active clubs an activity can be posted to; empty for someone who may not post club activities. */
  clubs: { id: string; name: string }[];
  mayTargetAll: boolean;
  onSuccess: () => void;
  onClose: () => void;
};

function textValue(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === 'string' ? value.trim() : '';
}

export function CommunityEventForm({
  estate,
  timezone,
  event,
  series,
  rts,
  clubs,
  mayTargetAll,
  onSuccess,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const id = useId();
  const original = event ?? series;
  const [mode, setMode] = useState(series ? 'series' : 'event');
  // 'all', 'rts', or 'club:<id>'. An activity keeps the club it was created for.
  const [audienceChoice, setAudienceChoice] = useState(() =>
    original?.club_id
      ? 'club:' + original.club_id
      : !mayTargetAll || original?.audience_type === 'rts'
        ? 'rts'
        : 'all',
  );
  const targetRts = audienceChoice === 'rts';
  const clubId = audienceChoice.startsWith('club:') ? audienceChoice.slice('club:'.length) : null;
  const clubLocked = Boolean(original?.club_id);
  const [rsvpEnabled, setRsvpEnabled] = useState(original?.rsvp_enabled ?? false);
  const [frequency, setFrequency] = useState<SeriesFrequency>(series?.frequency ?? 'weekly');
  const [poster, setPoster] = useState<File[]>([]);
  const [removePoster, setRemovePoster] = useState(false);
  const [formError, setFormError] = useState('');
  const save = useMutation({
    mutationFn: async (data: FormData) => {
      const categoryValue = textValue(data, 'category');
      const category: EventCategory =
        COMMUNITY_CATEGORIES.find((item) => item === categoryValue) ?? 'other';
      const audience: 'rts' | 'all' = targetRts ? 'rts' : 'all';
      const rtIds = targetRts ? data.getAll('rts').map(String) : [];
      if (targetRts && rtIds.length === 0) throw new Error('events.required_rt');
      const capacity = textValue(data, 'capacity');
      const fields = {
        category,
        title: textValue(data, 'title'),
        description_md: textValue(data, 'description') || null,
        location: textValue(data, 'location') || null,
        audience_type: audience,
        audience_rt_ids: rtIds,
        capacity: rsvpEnabled && capacity ? Number(capacity) : null,
        rsvp_enabled: rsvpEnabled,
        poster_path: removePoster ? null : (original?.poster_path ?? null),
        // The club is chosen once, when the activity is created.
        ...(!original && clubId ? { club_id: clubId } : {}),
      };
      if (fields.title.length < 3) throw new Error('events.title_short');
      if (mode === 'series') {
        const weekdays = data.getAll('weekday').map(Number);
        if (frequency !== 'monthly_by_date' && weekdays.length === 0)
          throw new Error('events.required_weekday');
        const startsOn = textValue(data, 'starts_on');
        const until = textValue(data, 'until_date');
        if (until && until < startsOn) throw new Error('events.invalid_range');
        await saveSeries(
          estate,
          series?.id,
          {
            ...fields,
            starts_on: startsOn,
            until_date: until || null,
            duration_minutes: Number(textValue(data, 'duration')),
            start_time: textValue(data, 'time'),
            frequency,
            by_weekday: frequency === 'monthly_by_date' ? null : weekdays,
            day_of_month: frequency === 'monthly_by_date' ? Number(textValue(data, 'day')) : null,
            week_of_month:
              frequency === 'monthly_by_weekday' ? Number(textValue(data, 'week')) : null,
          },
          poster[0],
        );
      } else {
        const start = textValue(data, 'start');
        const end = textValue(data, 'end');
        if (end <= start) throw new Error('events.invalid_range');
        await saveEvent(
          estate,
          event?.id,
          {
            ...fields,
            start_at: localToIso(start, timezone),
            end_at: localToIso(end, timezone),
          },
          poster[0],
        );
      }
    },
    onSuccess,
    onError: (error) => {
      setFormError(
        error instanceof Error && error.message.startsWith('events.')
          ? error.message
          : error && 'message' in error && error.message === 'event_capacity_below_rsvps'
            ? 'events.capacity_below_rsvps'
            : 'events.save_error',
      );
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    save.mutate(new FormData(event.currentTarget));
  }

  const selectClass =
    'sp-field';
  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
        {!original && (
          <div className="space-y-1">
            <label htmlFor={id + 'mode'}>{t('events.schedule_type')}</label>
            <select
              id={id + 'mode'}
              className={selectClass}
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="event">{t('events.single')}</option>
              <option value="series">{t('events.series')}</option>
            </select>
          </div>
        )}
        <div className="space-y-1">
          <label htmlFor={id + 'title'}>{t('events.title')}</label>
          <Input
            id={id + 'title'}
            name="title"
            required
            minLength={3}
            maxLength={120}
            defaultValue={original?.title}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={id + 'category'}>{t('events.category_label')}</label>
          <select
            id={id + 'category'}
            name="category"
            // A club's activity starts as sports; switching the audience while creating resets the default.
            key={original ? 'edit' : clubId ? 'club' : 'plain'}
            className={selectClass}
            defaultValue={original?.category ?? (clubId ? 'sports' : 'gathering')}
          >
            {COMMUNITY_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {t('events.category.' + category)}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor={id + 'description'}>{t('events.description')}</label>
          <Textarea
            id={id + 'description'}
            name="description"
            defaultValue={original?.description_md ?? ''}
            maxLength={6000}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={id + 'location'}>{t('events.location')}</label>
          <Input
            id={id + 'location'}
            name="location"
            defaultValue={original?.location ?? ''}
            maxLength={250}
          />
        </div>
        <p className="text-sm text-text-muted">{t('events.timezone', { timezone })}</p>
        {mode === 'event' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <label htmlFor={id + 'start'}>{t('events.start')}</label>
              <Input
                name="start"
                id={id + 'start'}
                type="datetime-local"
                required
                defaultValue={event && localDateTime(event.start_at, timezone)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <label htmlFor={id + 'end'}>{t('events.end')}</label>
              <Input
                name="end"
                id={id + 'end'}
                type="datetime-local"
                required
                defaultValue={event && localDateTime(event.end_at, timezone)}
              />
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1">
                <label htmlFor={id + 'starts_on'}>{t('events.starts_on')}</label>
                <Input
                  id={id + 'starts_on'}
                  name="starts_on"
                  type="date"
                  defaultValue={series?.starts_on ?? localDate(new Date(), timezone)}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <label htmlFor={id + 'until_date'}>{t('events.until_date')}</label>
                <Input
                  id={id + 'until_date'}
                  name="until_date"
                  type="date"
                  defaultValue={series?.until_date ?? ''}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <label htmlFor={id + 'time'}>{t('events.time')}</label>
                <Input
                  id={id + 'time'}
                  name="time"
                  type="time"
                  defaultValue={series?.start_time.slice(0, 5) ?? '08:00'}
                  required
                />
              </div>
              <div className="min-w-0 space-y-1">
                <label htmlFor={id + 'duration'}>{t('events.duration')}</label>
                <Input
                  id={id + 'duration'}
                  name="duration"
                  type="number"
                  min={15}
                  max={1440}
                  defaultValue={series?.duration_minutes ?? 60}
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor={id + 'frequency'}>{t('events.frequency_label')}</label>
              <select
                id={id + 'frequency'}
                className={selectClass}
                value={frequency}
                onChange={(e) =>
                  setFrequency(
                    SERIES_FREQUENCIES.find((value) => value === e.target.value) ?? 'weekly',
                  )
                }
              >
                {SERIES_FREQUENCIES.map((value) => (
                  <option key={value} value={value}>
                    {t('events.frequency.' + value)}
                  </option>
                ))}
              </select>
            </div>
            {frequency === 'monthly_by_date' ? (
              <div className="space-y-1">
                <label htmlFor={id + 'day'}>{t('events.day_of_month')}</label>
                <Input
                  id={id + 'day'}
                  name="day"
                  type="number"
                  min={1}
                  max={28}
                  defaultValue={series?.day_of_month ?? 1}
                  required
                />
              </div>
            ) : (
              <fieldset key={frequency} className="space-y-1">
                <legend>{t('events.weekdays')}</legend>
                <div className="flex flex-wrap gap-x-4">
                  {WEEKDAYS.map((weekday) => (
                    <label key={weekday} className="flex min-h-11 items-center gap-2">
                      <input
                        type={frequency === 'weekly' ? 'checkbox' : 'radio'}
                        name="weekday"
                        value={weekday}
                        required={frequency === 'monthly_by_weekday'}
                        defaultChecked={series?.by_weekday?.includes(weekday)}
                      />
                      {weekdayLabel.format(new Date(Date.UTC(2026, 0, 4 + weekday)))}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            {frequency === 'monthly_by_weekday' && (
              <div className="space-y-1">
                <label htmlFor={id + 'week'}>{t('events.week_of_month')}</label>
                <select
                  id={id + 'week'}
                  name="week"
                  className={selectClass}
                  defaultValue={series?.week_of_month ?? 1}
                >
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value === 5 ? t('events.last_week') : value}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        )}
        <div className="space-y-1">
          <label htmlFor={id + 'audience'}>{t('events.audience')}</label>
          <select
            id={id + 'audience'}
            className={selectClass}
            value={audienceChoice}
            disabled={clubLocked}
            onChange={(e) => setAudienceChoice(e.target.value)}
          >
            {mayTargetAll && <option value="all">{t('events.audience_all')}</option>}
            <option value="rts">{t('events.audience_rt')}</option>
            {clubs.map((club) => (
              <option key={club.id} value={'club:' + club.id}>
                {t('events.audience_club', { name: club.name })}
              </option>
            ))}
          </select>
          {clubLocked && <p className="text-sm text-text-muted">{t('events.club_locked')}</p>}
        </div>
        {targetRts && (
          <fieldset>
            <legend>{t('events.choose_rt')}</legend>
            <div className="flex flex-wrap gap-x-4">
              {rts.map((rt) => (
                <label key={rt.id} className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    name="rts"
                    value={rt.id}
                    defaultChecked={original?.audience_rt_ids.includes(rt.id)}
                  />
                  {t('events.rt', { number: rt.number })}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={rsvpEnabled}
            onChange={(e) => setRsvpEnabled(e.target.checked)}
          />
          {t('events.enable_rsvp')}
        </label>
        {rsvpEnabled && (
          <div className="space-y-1">
            <label htmlFor={id + 'capacity'}>{t('events.capacity')}</label>
            <Input
              id={id + 'capacity'}
              name="capacity"
              type="number"
              min={1}
              max={100000}
              defaultValue={original?.capacity ?? ''}
            />
          </div>
        )}
        <fieldset className="space-y-2">
          <legend>{t('events.poster')}</legend>
          {original?.poster_path && (
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={removePoster}
                onChange={(e) => setRemovePoster(e.target.checked)}
              />
              {t('events.remove_poster')}
            </label>
          )}
          <FileUpload
            accept={POSTER_TYPES}
            maxBytes={POSTER_MAX_BYTES}
            maxFiles={1}
            value={poster}
            onChange={setPoster}
          />
        </fieldset>
      </fieldset>
      {formError && <Alert variant="danger" title={t(formError)} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.isPending} loadingText={t('common.loading')}>
          {t('events.save')}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
          {t('events.close')}
        </Button>
      </div>
    </form>
  );
}
