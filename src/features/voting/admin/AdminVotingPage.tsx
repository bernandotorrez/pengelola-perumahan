import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus, Vote } from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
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
import { useAuth } from '@/features/auth/useAuth';
import { getEventTimezone, listEvents, listEventRts } from '@/features/events/api';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { listAdminPolls, listPollOptionLabels, type Poll } from './api';
import { PollActionDialog, type PollAction } from './PollActionDialog';
import { PollDraftForm, pollSelectClass } from './PollDraftForm';

const statuses = ['draft', 'open', 'closed', 'cancelled'] as const;
const statusStyles = {
  draft: 'bg-surface-subtle text-text-muted',
  open: 'bg-success-soft text-success-text',
  closed: 'bg-info-soft text-info-text',
  cancelled: 'bg-danger-soft text-danger-text',
};

export function AdminVotingPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Poll['status']>();
  const [page, setPage] = useState(0);
  const [editor, setEditor] = useState<{ poll?: Poll }>();
  const [action, setAction] = useState<PollAction>();
  const [announcement, setAnnouncement] = useState('');
  const [now, setNow] = useState(Date.now);
  const trigger = useRef<HTMLElement>(null);
  const estate = claims?.estate_id ?? '';
  const user = session?.user.id ?? '';
  const allAllowed = hasAnyRole(claims, ['sekretaris', 'ketua_rw', 'super_admin']);
  const rtScopes = claims?.rt_scopes ?? [];
  const mayCreate = allAllowed || (hasRole(claims, 'ketua_rt') && rtScopes.length > 0);
  const keys = ['voting', 'admin', estate, user, claims?.claims_version, claims?.aal];
  const polls = useQuery({
    queryKey: [...keys, estate, 'polls', status, page],
    queryFn: () => listAdminPolls(estate, status, page * 20),
    enabled: Boolean(estate),
    refetchInterval: 30_000,
  });
  const timezone = useQuery({
    queryKey: ['event-timezone', estate],
    queryFn: () => getEventTimezone(estate),
    enabled: Boolean(estate),
  });
  const rts = useQuery({
    queryKey: [...keys, estate, 'rts'],
    queryFn: () => listEventRts(estate),
    enabled: Boolean(estate),
  });
  const editingId = editor?.poll?.id;
  const options = useQuery({
    queryKey: [...keys, estate, 'options', editingId],
    queryFn: () => listPollOptionLabels(estate, editingId ?? ''),
    enabled: Boolean(estate && editingId),
    staleTime: 0,
  });
  const meetings = useQuery({
    queryKey: [...keys, estate, 'meetings'],
    queryFn: () => listEvents(estate, { kind: 'board_meeting' }),
    enabled: Boolean(estate && editor),
  });
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  function restoreFocus(event: Event) {
    event.preventDefault();
    if (trigger.current?.isConnected) trigger.current.focus();
    else document.querySelector<HTMLElement>('main h1')?.focus();
  }

  function refresh(message: string) {
    setEditor(undefined);
    setAction(undefined);
    setAnnouncement(message);
    void queryClient.invalidateQueries({ queryKey: ['voting'] });
  }

  function openEditor(element: HTMLElement, poll?: Poll) {
    trigger.current = element;
    setAnnouncement('');
    setEditor({ poll });
  }

  function openAction(element: HTMLElement, item: PollAction) {
    trigger.current = element;
    setAnnouncement('');
    setAction(item);
  }

  const format =
    timezone.data &&
    new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: timezone.data,
    });

  const allowedRts = (rts.data ?? []).filter((rt) => allAllowed || rtScopes.includes(rt.id));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('voting_admin.heading')}
        actions={
          mayCreate && (
            <Button
              disabled={!timezone.isSuccess || !rts.isSuccess}
              onClick={(event) => openEditor(event.currentTarget)}
            >
              <Plus className="mr-1 inline size-4" aria-hidden="true" />
              {t('voting_admin.create')}
            </Button>
          )
        }
      />
      <div aria-live="polite">
        {announcement && <Alert variant="success">{announcement}</Alert>}
      </div>
      <label className="block max-w-56 space-y-1 text-sm font-semibold">
        <span>{t('voting_admin.filter')}</span>
        <select
          className={pollSelectClass}
          value={status ?? ''}
          onChange={(event) => {
            setStatus(statuses.find((item) => item === event.target.value));
            setPage(0);
          }}
        >
          <option value="">{t('voting_admin.all_statuses')}</option>
          {statuses.map((item) => (
            <option key={item} value={item}>
              {t('voting_admin.status.' + item)}
            </option>
          ))}
        </select>
      </label>
      {(polls.isPending || timezone.isPending || rts.isPending) && (
        <p role="status">{t('common.loading')}</p>
      )}
      {(polls.isError || timezone.isError || rts.isError) && (
        <Alert
          variant="danger"
          title={t('voting_admin.load_error')}
          action={
            <Button
              variant="outline"
              onClick={() => {
                if (polls.isError) void polls.refetch();
                if (timezone.isError) void timezone.refetch();
                if (rts.isError) void rts.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {polls.isSuccess && polls.data.polls.length === 0 && (
        <EmptyState title={t('voting_admin.empty')} icon={<Vote aria-hidden="true" />} />
      )}
      {polls.isSuccess && polls.data.polls.length > 0 && (
        <ul className="divide-y divide-divider rounded-2xl border border-divider bg-surface">
          {polls.data.polls.map((poll) => {
            const owns = poll.created_by === user;
            const canManage =
              allAllowed ||
              (mayCreate &&
                poll.audience_rt_ids.length > 0 &&
                poll.audience_rt_ids.every((id) => rtScopes.includes(id)));
            const canOpen = canManage && (owns || allAllowed);
            const canChangeStatus =
              canManage && (owns || hasAnyRole(claims, ['ketua_rw', 'super_admin']));
            const expired = now >= Date.parse(poll.closes_at);
            const begins = now >= Date.parse(poll.opens_at);
            const draftHint = expired
              ? 'schedule_passed'
              : poll.auto_open
                ? 'auto_open'
                : 'manual_open';
            const openHelpId = `voting-open-help-${poll.id}`;
            const audience = poll.audience_rt_ids
              .map((id) => rts.data?.find((rt) => rt.id === id)?.number)
              .filter((number) => number !== undefined)
              .map((number) => t('voting_admin.rt', { number }));
            return (
              <li key={poll.id} className="min-w-0 space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h2 className="min-w-0 wrap-anywhere text-lg font-semibold">{poll.title}</h2>
                  <span
                    className={
                      'rounded-md px-2 py-1 text-xs font-semibold ' + statusStyles[poll.status]
                    }
                  >
                    {t('voting_admin.status.' + poll.status)}
                  </span>
                </div>
                <dl className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <dt className="text-text-muted">{t('voting_admin.audience')}</dt>
                    <dd>
                      {poll.audience_rt_ids.length === 0
                        ? t('voting_admin.all_homes')
                        : audience.join(', ') || t('voting_admin.selected_rts')}
                    </dd>
                  </div>
                  {format && (
                    <>
                      <div>
                        <dt className="text-text-muted">{t('voting_admin.opens')}</dt>
                        <dd>
                          <time dateTime={poll.opens_at}>
                            {format.format(new Date(poll.opens_at))}
                          </time>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-text-muted">{t('voting_admin.closes')}</dt>
                        <dd>
                          <time dateTime={poll.closes_at}>
                            {format.format(new Date(poll.closes_at))}
                          </time>
                        </dd>
                      </div>
                    </>
                  )}
                  {poll.cancel_reason && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <dt className="text-text-muted">{t('voting_admin.cancel_reason')}</dt>
                      <dd className="wrap-anywhere">{poll.cancel_reason}</dd>
                    </div>
                  )}
                  {poll.close_reason && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <dt className="text-text-muted">{t('voting_admin.close_reason')}</dt>
                      <dd className="wrap-anywhere">{poll.close_reason}</dd>
                    </div>
                  )}
                </dl>
                {poll.status === 'draft' && (
                  <p id={openHelpId} className="text-sm text-text-muted">
                    {t('voting_admin.' + draftHint)}
                    {canOpen && !begins && format &&
                      ` ${t('voting_admin.open_available_at', {
                        time: format.format(new Date(poll.opens_at)),
                      })}`}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {poll.status === 'draft' && owns && canManage && (
                    <Button
                      variant="outline"
                      disabled={!timezone.isSuccess || !rts.isSuccess}
                      onClick={(event) => openEditor(event.currentTarget, poll)}
                    >
                      {t('voting_admin.edit')}
                    </Button>
                  )}
                  {poll.status === 'draft' && canOpen && (
                    <Button
                      variant="outline"
                      disabled={!begins || expired || !timezone.data}
                      aria-describedby={openHelpId}
                      onClick={(event) => openAction(event.currentTarget, { poll, type: 'open' })}
                    >
                      {t('voting_admin.actions.open')}
                    </Button>
                  )}
                  {poll.status === 'open' && canChangeStatus && !expired && timezone.data && (
                    <>
                      <Button
                        variant="outline"
                        onClick={(event) =>
                          openAction(event.currentTarget, { poll, type: 'extend' })
                        }
                      >
                        {t('voting_admin.actions.extend')}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={(event) =>
                          openAction(event.currentTarget, { poll, type: 'close' })
                        }
                      >
                        {t('voting_admin.actions.close')}
                      </Button>
                    </>
                  )}
                  {(poll.status === 'open' || poll.status === 'draft') &&
                    canChangeStatus &&
                    timezone.data && (
                      <Button
                        variant="outline"
                        onClick={(event) =>
                          openAction(event.currentTarget, { poll, type: 'cancel' })
                        }
                      >
                        {t('voting_admin.actions.cancel')}
                      </Button>
                    )}
                  {poll.status !== 'draft' && (
                    <Button asChild variant="ghost">
                      <Link to="/voting/$id" params={{ id: poll.id }}>
                        {t('voting_admin.details')}
                      </Link>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(page > 0 || polls.data?.hasMore) && (
        <nav aria-label={t('voting_admin.pagination')} className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
            {t('voting_admin.previous')}
          </Button>
          <Button
            variant="outline"
            disabled={!polls.data?.hasMore}
            onClick={() => setPage(page + 1)}
          >
            {t('voting_admin.next')}
          </Button>
        </nav>
      )}
      {editor && timezone.data && (
        <Dialog open onOpenChange={(open) => !open && setEditor(undefined)}>
          <DialogContent className="sm:max-w-2xl" onCloseAutoFocus={restoreFocus}>
            <DialogHeader>
              <DialogTitle>{t('voting_admin.' + (editor.poll ? 'edit' : 'create'))}</DialogTitle>
              <DialogDescription>{t('voting_admin.editor_help')}</DialogDescription>
            </DialogHeader>
            {editingId && options.isPending && <p role="status">{t('common.loading')}</p>}
            {editingId && options.isError && (
              <Alert
                variant="danger"
                title={t('voting_admin.load_error')}
                action={
                  <Button variant="outline" onClick={() => void options.refetch()}>
                    {t('common.retry')}
                  </Button>
                }
              />
            )}
            {(!editingId || options.isSuccess) && (
              <PollDraftForm
                poll={editor.poll}
                options={editingId ? options.data : undefined}
                zone={timezone.data}
                rts={allowedRts}
                allAllowed={allAllowed}
                meetings={meetings.data ?? []}
                meetingsFailed={meetings.isError}
                onSave={() => {
                  setStatus('draft');
                  setPage(0);
                  refresh(t('voting_admin.saved'));
                }}
              />
            )}
          </DialogContent>
        </Dialog>
      )}
      {action && timezone.data && (
        <PollActionDialog
          action={action}
          zone={timezone.data}
          onClose={() => setAction(undefined)}
          onSuccess={() => {
            setStatus(undefined);
            setPage(0);
            refresh(t('voting_admin.updated.' + action.type));
          }}
          restoreFocus={restoreFocus}
        />
      )}
    </div>
  );
}
