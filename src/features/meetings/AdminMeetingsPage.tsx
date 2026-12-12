import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus } from '@/components/icons';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import {
  cancelEvent,
  getEventTimezone,
  listEvents,
  saveEvent,
  type EventRow,
} from '@/features/events/api';
import { localDateTime, localToIso } from '@/features/events/calendar';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { getTextItems, lines } from './api';
import { MeetingAttachments } from './MeetingAttachments';
import { MeetingManagement } from './MeetingManagement';

export function AdminMeetingsPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { claims, session } = useAuth();
  const estate = claims?.estate_id ?? '';
  const user = session?.user.id ?? '';
  const secretary = hasRole(claims, 'sekretaris');
  const manager = hasAnyRole(claims, ['sekretaris', 'ketua_rw', 'super_admin']);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string>();
  const zone = useQuery({
    queryKey: ['event-timezone', estate],
    queryFn: () => getEventTimezone(estate),
    enabled: Boolean(estate),
  });
  const meetings = useQuery({
    queryKey: ['events', 'board', estate, user, claims?.claims_version, claims?.aal],
    queryFn: () => listEvents(estate, { kind: 'board_meeting' }),
    enabled: Boolean(estate),
  });
  const open = meetings.data?.find((event) => event.id === selected);
  const format =
    zone.data &&
    new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: zone.data,
    });
  function refresh() {
    void client.invalidateQueries({ queryKey: ['events'] });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('meetings.heading')}
        actions={
          manager &&
          zone.isSuccess && (
            <Button
              onClick={() => {
                setSelected(undefined);
                setCreating(true);
              }}
            >
              <Plus aria-hidden="true" />
              {t('meetings.create')}
            </Button>
          )
        }
      />
      {(meetings.isPending || zone.isPending) && <p role="status">{t('common.loading')}</p>}
      {(meetings.isError || zone.isError) && (
        <Alert variant="danger" title={t('meetings.load_error')} />
      )}
      {creating && zone.data && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">{t('meetings.create')}</h2>
          <MeetingForm
            estate={estate}
            timezone={zone.data}
            onClose={() => setCreating(false)}
            onSaved={(id) => {
              setCreating(false);
              setSelected(id);
              refresh();
            }}
          />
        </Card>
      )}
      {open && zone.data && (
        <OpenMeeting
          key={open.id}
          event={open}
          timezone={zone.data}
          secretary={secretary}
          manager={manager}
          editable={manager && (secretary || open.created_by === user)}
          onChange={refresh}
          onClose={() => setSelected(undefined)}
        />
      )}
      {meetings.isSuccess && meetings.data.length === 0 && (
        <p className="text-text-muted">{t('meetings.empty')}</p>
      )}
      {meetings.isSuccess && meetings.data.length > 0 && (
        <ul className="divide-y divide-divider rounded-lg border border-divider bg-surface">
          {meetings.data.map((event) => (
            <li
              key={event.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <Link
                  to="/kegiatan/$id"
                  params={{ id: event.id }}
                  className="sp-focus wrap-anywhere font-semibold underline"
                >
                  {event.title}
                </Link>
                {format && (
                  <p className="text-sm text-text-muted">
                    <time dateTime={event.start_at}>{format.format(new Date(event.start_at))}</time>
                  </p>
                )}
                {event.status === 'cancelled' && (
                  <p className="text-sm text-text-muted">{t('meetings.cancelled')}</p>
                )}
              </div>
              <Button
                variant="outline"
                aria-expanded={selected === event.id}
                aria-label={t('meetings.open_named', { title: event.title })}
                onClick={() => {
                  setCreating(false);
                  setSelected(selected === event.id ? undefined : event.id);
                }}
              >
                {t('meetings.open')}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OpenMeeting({
  event,
  timezone,
  secretary,
  manager,
  editable,
  onChange,
  onClose,
}: {
  event: EventRow;
  timezone: string;
  secretary: boolean;
  manager: boolean;
  editable: boolean;
  onChange: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(false);
  const [reason, setReason] = useState<string>();
  const cancel = useMutation({
    mutationFn: (value: string) => cancelEvent(event.estate_id, event.id, value),
    onSuccess: () => {
      setReason(undefined);
      onChange();
    },
  });
  return (
    <Card className="space-y-4">
      <h2 className="wrap-anywhere text-lg font-semibold">{event.title}</h2>
      <div className="flex flex-wrap gap-2">
        {editable && event.status === 'scheduled' && (
          <Button variant="outline" aria-expanded={edit} onClick={() => setEdit(!edit)}>
            {t('meetings.edit')}
          </Button>
        )}
        {editable && event.status === 'scheduled' && (
          <Button
            variant="outline"
            aria-expanded={reason !== undefined}
            onClick={() => setReason(reason === undefined ? '' : undefined)}
          >
            {t('meetings.cancel')}
          </Button>
        )}
        <Button variant="ghost" onClick={onClose}>
          {t('events.close')}
        </Button>
      </div>
      {reason !== undefined && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            cancel.mutate(reason.trim());
          }}
        >
          <label htmlFor="meeting-cancel-reason">{t('events.cancel_reason')}</label>
          <Input
            id="meeting-cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
            maxLength={250}
          />
          {cancel.isError && <Alert variant="danger" title={t('meetings.save_error')} />}
          <Button
            variant="destructive"
            type="submit"
            disabled={!reason.trim()}
            loading={cancel.isPending}
            loadingText={t('common.loading')}
          >
            {t('meetings.cancel')}
          </Button>
        </form>
      )}
      {edit && (
        <MeetingForm
          estate={event.estate_id}
          timezone={timezone}
          event={event}
          onClose={() => setEdit(false)}
          onSaved={() => {
            setEdit(false);
            onChange();
          }}
        />
      )}
      <MeetingAttachments event={event} editable={editable && event.status === 'scheduled'} />
      <MeetingManagement
        event={event}
        timezone={timezone}
        manager={manager}
        secretary={secretary}
      />
    </Card>
  );
}

function MeetingForm({
  estate,
  timezone,
  event,
  onClose,
  onSaved,
}: {
  estate: string;
  timezone: string;
  event?: EventRow;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const value = (field: string) => String(form.get(field) ?? '').trim();
      const start = value('start');
      const end = value('end');
      const agenda = lines(value('agenda'));
      const location = value('location');
      const online = value('online');
      if (end <= start) throw new Error('events.invalid_range');
      if (!location && !online) throw new Error('meetings.required_location');
      if (agenda.length === 0) throw new Error('meetings.required_agenda');
      if (online) {
        const url = new URL(online);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
          throw new Error('meetings.invalid_link');
      }
      return saveEvent(
        estate,
        event?.id,
        {
          title: value('title'),
          category: 'meeting',
          agenda: agenda.map((title) => ({ title })),
          description_md: value('description') || null,
          location: location || null,
          online_url: online || null,
          start_at: localToIso(start, timezone),
          end_at: localToIso(end, timezone),
          rsvp_enabled: true,
          audience_type: 'all',
        },
        undefined,
        'board_meeting',
      );
    },
    onSuccess: onSaved,
  });
  const errorKey =
    save.error instanceof Error && /^(events|meetings)\./.test(save.error.message)
      ? save.error.message
      : 'meetings.save_error';
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(new FormData(e.currentTarget));
      }}
    >
      <fieldset className="space-y-3" disabled={save.isPending}>
        <div className="space-y-1">
          <label htmlFor={id + 'title'}>{t('meetings.title')}</label>
          <Input
            id={id + 'title'}
            name="title"
            required
            minLength={3}
            maxLength={120}
            defaultValue={event?.title}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={id + 'description'}>{t('events.description')}</label>
          <Textarea
            id={id + 'description'}
            name="description"
            maxLength={6000}
            defaultValue={event?.description_md ?? ''}
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={id + 'agenda'}>{t('meetings.agenda_lines')}</label>
          <Textarea
            id={id + 'agenda'}
            name="agenda"
            required
            maxLength={6000}
            defaultValue={event ? getTextItems(event.agenda, 'title').join('\n') : ''}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <label htmlFor={id + 'location'}>{t('events.location')}</label>
            <Input
              id={id + 'location'}
              name="location"
              maxLength={250}
              defaultValue={event?.location ?? ''}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor={id + 'online'}>{t('events.online_url')}</label>
            <Input
              id={id + 'online'}
              name="online"
              type="url"
              maxLength={600}
              defaultValue={event?.online_url ?? ''}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor={id + 'start'}>{t('events.start')}</label>
            <Input
              id={id + 'start'}
              name="start"
              type="datetime-local"
              required
              defaultValue={event && localDateTime(event.start_at, timezone)}
            />
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor={id + 'end'}>{t('events.end')}</label>
            <Input
              id={id + 'end'}
              name="end"
              type="datetime-local"
              required
              defaultValue={event && localDateTime(event.end_at, timezone)}
            />
          </div>
        </div>
        <p className="text-sm text-text-muted">{t('events.timezone', { timezone })}</p>
      </fieldset>
      {save.isError && <Alert variant="danger" title={t(errorKey)} />}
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
