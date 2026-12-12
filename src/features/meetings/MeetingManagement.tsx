import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import type { EventRow } from '@/features/events/api';
import {
  addAction,
  getMeetingActions,
  getMinutes,
  getTextItems,
  inviteToMeeting,
  lines,
  listMeetingAttendees,
  listMeetingInvitees,
  publishMinutes,
  saveMinutes,
  type MeetingAction,
  type MeetingAttendee,
  type Minutes,
} from './api';

type Candidate = Awaited<ReturnType<typeof listMeetingInvitees>>[number];

export function MeetingManagement({
  event,
  timezone,
  manager,
  secretary,
}: {
  event: EventRow;
  timezone: string;
  manager: boolean;
  secretary: boolean;
}) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const client = useQueryClient();
  const [now] = useState(Date.now);
  const queryKey = [
    'meetings',
    event.estate_id,
    event.id,
    session?.user.id,
    claims?.claims_version,
    claims?.aal,
  ];
  const attendees = useQuery({
    queryKey: [...queryKey, 'attendees', event.id],
    queryFn: () => listMeetingAttendees(event.id),
  });
  const minutes = useQuery({
    queryKey: [...queryKey, 'minutes', event.estate_id, event.id],
    queryFn: () => getMinutes(event.estate_id, event.id),
  });
  const actions = useQuery({
    queryKey: [...queryKey, 'actions', event.estate_id, event.id],
    queryFn: () => getMeetingActions(event.estate_id, event.id),
  });
  const candidates = useQuery({
    queryKey: [...queryKey, 'candidates'],
    queryFn: listMeetingInvitees,
    enabled: manager,
  });
  const canInvite =
    manager && event.status === 'scheduled' && new Date(event.start_at).getTime() > now;
  const canTakeMinutes =
    secretary &&
    event.status !== 'cancelled' &&
    new Date(event.start_at).getTime() <= now &&
    !minutes.data?.published_at;
  const canPublish = new Date(event.end_at).getTime() <= now;

  function refresh() {
    return client.invalidateQueries({ queryKey });
  }

  if (attendees.isError || minutes.isError || actions.isError || candidates.isError) {
    return (
      <Alert
        variant="danger"
        title={t('meetings.load_error')}
        action={
          <Button variant="outline" onClick={() => void refresh()}>
            {t('common.retry')}
          </Button>
        }
      />
    );
  }
  if (
    !attendees.isSuccess ||
    !minutes.isSuccess ||
    !actions.isSuccess ||
    (manager && !candidates.isSuccess)
  )
    return <p role="status">{t('common.loading')}</p>;

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="font-semibold">{t('meetings.attendees')}</h3>
        {attendees.data.length === 0 ? (
          <p className="text-sm text-text-muted">{t('meetings.no_attendees')}</p>
        ) : (
          <ul className="divide-y divide-divider rounded-md border border-divider">
            {attendees.data.map((entry) => (
              <li key={entry.user_id} className="flex flex-wrap justify-between gap-2 p-2">
                <span className="wrap-anywhere">{entry.full_name}</span>
                <span className="text-sm text-text-muted">
                  {entry.rsvp ? t('events.response.' + entry.rsvp) : t('meetings.no_rsvp')}
                </span>
              </li>
            ))}
          </ul>
        )}
        {canInvite && candidates.data && (
          <InviteParticipants
            event={event}
            candidates={candidates.data}
            attendees={attendees.data}
            onSuccess={refresh}
          />
        )}
      </section>

      {minutes.data?.published_at && (
        <Alert
          title={t('meetings.published')}
          variant="success"
          action={
            <Button variant="outline" asChild>
              <Link to="/admin/dokumen">{t('meetings.open_documents')}</Link>
            </Button>
          }
        />
      )}
      {canTakeMinutes && (
        <MinutesEditor
          event={event}
          minutes={minutes.data}
          attendees={attendees.data}
          onSuccess={refresh}
        />
      )}
      {minutes.data && (
        <>
          <section className="space-y-2">
            <h3 className="font-semibold">{t('meetings.actions')}</h3>
            {actions.data.length > 0 && (
              <ul className="divide-y divide-divider rounded-md border border-divider">
                {actions.data.map((action) => (
                  <li key={action.id} className="space-y-1 p-2">
                    <p className="wrap-anywhere font-semibold">{action.title}</p>
                    <p className="text-sm text-text-muted">
                      {[
                        candidates.data?.find(
                          (candidate) => candidate.user_id === action.assignee_id,
                        )?.full_name ??
                          attendees.data.find((person) => person.user_id === action.assignee_id)
                            ?.full_name,
                        action.due_date && formatDueDate(action.due_date),
                        action.done_at && t('meetings.completed'),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {canTakeMinutes && candidates.data && (
              <NewAction event={event} candidates={candidates.data} onSuccess={refresh} />
            )}
          </section>
          {canTakeMinutes && canPublish && minutes.data.summary_md && (
            <PublishButton
              event={event}
              minutes={minutes.data}
              attendees={attendees.data}
              actions={actions.data}
              candidates={candidates.data ?? []}
              timezone={timezone}
              onSuccess={refresh}
              onChange={refresh}
            />
          )}
        </>
      )}
    </div>
  );
}

export function formatDueDate(value: string) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', dateStyle: 'medium' }).format(
    new Date(value + 'T00:00:00Z'),
  );
}

function InviteParticipants({
  event,
  candidates,
  attendees,
  onSuccess,
}: {
  event: EventRow;
  candidates: Candidate[];
  attendees: MeetingAttendee[];
  onSuccess: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [role, setRole] = useState('');
  const invited = new Set(attendees.map((entry) => entry.user_id));
  const people = candidates.filter((entry) => !invited.has(entry.user_id));
  const roles = [...new Set(people.flatMap((entry) => entry.roles))];
  const matches = people.filter(
    (entry) =>
      (!role || entry.roles.some((value) => value === role)) &&
      entry.full_name.toLocaleLowerCase('id-ID').includes(search.trim().toLocaleLowerCase('id-ID')),
  );
  const invite = useMutation({
    mutationFn: (users: string[]) => inviteToMeeting(event.id, users),
    onSuccess: async () => {
      setSelected([]);
      await onSuccess();
    },
  });
  function toggle(user: string) {
    setSelected((current) =>
      current.includes(user) ? current.filter((item) => item !== user) : [...current, user],
    );
  }
  if (people.length === 0) return null;
  return (
    <details className="rounded-md border border-divider px-3 py-2">
      <summary className="sp-focus cursor-pointer py-2 font-semibold">
        {t('meetings.invite')}
      </summary>
      <form
        className="space-y-3 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          invite.mutate(selected);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor={id + 'search'}>{t('meetings.search')}</label>
            <Input
              id={id + 'search'}
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor={id + 'role'}>{t('meetings.role')}</label>
            <select
              className="sp-field"
              id={id + 'role'}
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="">{t('meetings.all_roles')}</option>
              {roles.map((value) => (
                <option value={value} key={value}>
                  {t('meetings.roles.' + value)}
                </option>
              ))}
            </select>
          </div>
        </div>
        {role && matches.length > 0 && (
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              setSelected((current) => [
                ...new Set([...current, ...matches.map((entry) => entry.user_id)]),
              ])
            }
          >
            {t('meetings.select_role_matches', { count: matches.length })}
          </Button>
        )}
        <fieldset className="max-h-64 overflow-y-auto rounded-md border border-divider px-2">
          <legend className="px-1">{t('meetings.select_users')}</legend>
          {matches.length === 0 && (
            <p className="py-2 text-sm text-text-muted">{t('meetings.no_matches')}</p>
          )}
          {matches.slice(0, 50).map((entry) => (
            <label className="flex min-h-11 items-center gap-2" key={entry.user_id}>
              <input
                type="checkbox"
                checked={selected.includes(entry.user_id)}
                onChange={() => toggle(entry.user_id)}
              />
              {entry.full_name}
            </label>
          ))}
          {matches.length > 50 && (
            <p className="py-2 text-sm text-text-muted">{t('meetings.more_matches')}</p>
          )}
        </fieldset>
        {selected.length > 0 && (
          <Button type="button" variant="ghost" onClick={() => setSelected([])}>
            {t('meetings.clear_selection', { count: selected.length })}
          </Button>
        )}
        <Button
          type="submit"
          loading={invite.isPending}
          loadingText={t('common.loading')}
          disabled={selected.length === 0}
        >
          {t('meetings.send_invites', { count: selected.length })}
        </Button>
        {invite.isError && <Alert variant="danger" title={t('meetings.invite_error')} />}
        {invite.isSuccess && (
          <p role="status">{t('meetings.invited_count', { count: invite.data })}</p>
        )}
      </form>
    </details>
  );
}

function MinutesEditor({
  event,
  minutes,
  attendees,
  onSuccess,
}: {
  event: EventRow;
  minutes: Minutes | null;
  attendees: MeetingAttendee[];
  onSuccess: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const save = useMutation({
    mutationFn: (form: FormData) =>
      saveMinutes(
        event.id,
        String(form.get('summary') ?? ''),
        lines(String(form.get('decisions') ?? '')),
        form.getAll('attendance').map(String),
      ),
    onSuccess,
  });
  return (
    <form
      className="space-y-3 border-t border-divider pt-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(new FormData(e.currentTarget));
      }}
    >
      <h3 className="font-semibold">{t('meetings.minutes')}</h3>
      <div className="space-y-1">
        <label htmlFor={id + 'summary'}>{t('meetings.summary')}</label>
        <Textarea
          id={id + 'summary'}
          name="summary"
          required
          maxLength={12000}
          defaultValue={minutes?.summary_md}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={id + 'decisions'}>{t('meetings.decision_lines')}</label>
        <Textarea
          id={id + 'decisions'}
          name="decisions"
          maxLength={10000}
          defaultValue={minutes ? getTextItems(minutes.decisions, 'text').join('\n') : ''}
        />
      </div>
      {attendees.length > 0 && (
        <fieldset>
          <legend>{t('meetings.attendance')}</legend>
          <div className="flex flex-wrap gap-x-4">
            {attendees.map((entry) => (
              <label key={entry.user_id} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  name="attendance"
                  value={entry.user_id}
                  defaultChecked={entry.attended ?? false}
                />
                {entry.full_name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Button type="submit" loading={save.isPending} loadingText={t('common.loading')}>
        {t('meetings.save_minutes')}
      </Button>
      {save.isError && <Alert variant="danger" title={t('meetings.save_error')} />}
      {save.isSuccess && <p role="status">{t('meetings.minutes_saved')}</p>}
    </form>
  );
}

function NewAction({
  event,
  candidates,
  onSuccess,
}: {
  event: EventRow;
  candidates: Candidate[];
  onSuccess: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [title, setTitle] = useState('');
  const [assignee, setAssignee] = useState('');
  const [due, setDue] = useState('');
  const save = useMutation({
    mutationFn: () => addAction(event.id, title, assignee, due),
    onSuccess: async () => {
      setTitle('');
      setAssignee('');
      setDue('');
      await onSuccess();
    },
  });
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="space-y-1">
        <label htmlFor={id + 'title'}>{t('meetings.action_title')}</label>
        <Input
          id={id + 'title'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          minLength={3}
          maxLength={300}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <label htmlFor={id + 'assignee'}>{t('meetings.assignee')}</label>
          <select
            className="sp-field"
            id={id + 'assignee'}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            required
          >
            <option value="">{t('meetings.choose_assignee')}</option>
            {candidates.map((entry) => (
              <option key={entry.user_id} value={entry.user_id}>
                {entry.full_name}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 space-y-1">
          <label htmlFor={id + 'due'}>{t('meetings.due')}</label>
          <Input
            id={id + 'due'}
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            required
          />
        </div>
      </div>
      <Button
        variant="outline"
        type="submit"
        loading={save.isPending}
        loadingText={t('common.loading')}
      >
        {t('meetings.add_action')}
      </Button>
      {save.isError && <Alert variant="danger" title={t('meetings.save_error')} />}
    </form>
  );
}

function PublishButton({
  event,
  minutes,
  attendees,
  actions,
  candidates,
  timezone,
  onSuccess,
  onChange,
}: {
  event: EventRow;
  minutes: Minutes;
  attendees: MeetingAttendee[];
  actions: MeetingAction[];
  candidates: Candidate[];
  timezone: string;
  onSuccess: () => Promise<unknown>;
  onChange: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const publish = useMutation({
    mutationFn: async () => {
      const { renderMeetingMinutes } = await import('./MeetingMinutesPdf');
      const pdf = await renderMeetingMinutes({
        event,
        minutes,
        actions,
        attendees,
        timezone,
        assignees: new Map(candidates.map((entry) => [entry.user_id, entry.full_name])),
        labels: {
          title: t('meetings.document_title', { title: event.title }),
          summary: t('meetings.summary'),
          decisions: t('meetings.decisions'),
          actions: t('meetings.actions'),
          attendance: t('meetings.attendance'),
          none: t('meetings.none'),
        },
      });
      await publishMinutes(event, minutes, pdf);
    },
    onSuccess,
    onError: () => {
      void onChange();
    },
  });

  return (
    <div className="space-y-2">
      {!confirm ? (
        <Button onClick={() => setConfirm(true)}>{t('meetings.publish')}</Button>
      ) : (
        <>
          <p>{t('meetings.publish_confirmation')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => publish.mutate()}
              loading={publish.isPending}
              loadingText={t('common.loading')}
            >
              {t('meetings.publish')}
            </Button>
            <Button
              variant="outline"
              onClick={() => setConfirm(false)}
              disabled={publish.isPending}
            >
              {t('events.close')}
            </Button>
          </div>
        </>
      )}
      {publish.isError && <Alert variant="danger" title={t('meetings.publish_error')} />}
    </div>
  );
}
