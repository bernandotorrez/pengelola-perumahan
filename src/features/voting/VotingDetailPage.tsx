import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SafeMarkdown } from '@/components/common/SafeMarkdown';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { castVote, readPoll, readPollResults, type Poll, type PollOption } from './api';
import { PollDiscussion } from './PollDiscussion';
import { VotingResultsPanel } from './VotingResultsPanel';

export function VotingDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const client = useQueryClient();
  const pollKey = ['voting', 'resident-poll', estateId, userId, id];
  const resultsKey = ['voting', 'results', estateId, userId, id];
  const data = useQuery({
    queryKey: pollKey,
    queryFn: () => readPoll(estateId, id),
    enabled: Boolean(estateId && userId),
    refetchInterval: 30_000,
  });
  const poll = data.data?.poll;
  const vote = data.data?.vote;
  const showResults = poll?.status === 'open' || poll?.status === 'closed';
  const results = useQuery({
    queryKey: resultsKey,
    queryFn: () => readPollResults(id),
    enabled: showResults,
    refetchInterval: poll?.status === 'open' ? 30_000 : false,
  });

  return (
    <div className="space-y-4">
      <PageHeader title={poll?.title ?? t('voting.title')} backTo="/voting" />
      {data.isPending && <p role="status">{t('common.loading')}</p>}
      {data.error && <Alert variant="danger">{t(toAppError(data.error).messageKey)}</Alert>}
      {data.isSuccess && !poll && <Alert variant="warning">{t('voting.not_found')}</Alert>}
      {poll && (
        <>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-surface-subtle px-3 py-1 text-sm font-semibold">
                {t(`voting.status.${poll.status}`)}
              </span>
              <p className="text-sm text-text-muted">
                {t('voting.closes', { time: formatDateTime(poll.closes_at) })}
              </p>
            </div>
            {poll.description_md && <SafeMarkdown content={poll.description_md} />}
            {poll.cancel_reason && (
              <p>{t('voting.cancelled_reason', { reason: poll.cancel_reason })}</p>
            )}
          </Card>
          {poll.status === 'open' && (
            <Card className="space-y-3">
              <CardTitle>{t('voting.choice')}</CardTitle>
              {vote?.can_vote && data.data ? (
                <VoteForm
                  key={`${id}/${vote.unit_label}`}
                  poll={poll}
                  options={data.data.options}
                  unit={vote.unit_label}
                  onVoted={async () => {
                    await Promise.all([
                      client.invalidateQueries({ queryKey: pollKey }),
                      client.invalidateQueries({ queryKey: resultsKey }),
                    ]);
                  }}
                />
              ) : (
                <p role="status">{t(vote?.has_voted ? 'voting.recorded' : 'voting.cannot_vote')}</p>
              )}
            </Card>
          )}
          {showResults && (
            <VotingResultsPanel
              poll={poll}
              results={results.data}
              loading={results.isPending}
              error={results.error}
            />
          )}
          {showResults && <PollDiscussion pollId={poll.id} canPost={Boolean(vote?.eligible)} />}
        </>
      )}
    </div>
  );
}

function VoteForm({
  poll,
  options,
  unit,
  onVoted,
}: {
  poll: Poll;
  options: PollOption[];
  unit: string;
  onVoted: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [requestId, setRequestId] = useState<string>();
  const multiple = poll.type === 'multiple_choice';
  const mutation = useMutation({
    mutationFn: (nonce: string) => castVote(poll.id, selected, nonce),
    onSuccess: async () => {
      setConfirming(false);
      setSelected([]);
      await onVoted();
    },
  });
  function updateChoice(id: string) {
    setRequestId(undefined);
    mutation.reset();
    setSelected((current) => {
      if (!multiple) return [id];
      if (current.includes(id)) return current.filter((choice) => choice !== id);
      return current.length < poll.max_choices ? [...current, id] : current;
    });
  }

  return (
    <div className="space-y-3">
      {unit && <p>{t('voting.for_unit', { unit })}</p>}
      <fieldset className="space-y-2" disabled={mutation.isPending}>
        <legend className="mb-2 text-sm text-text-muted">
          {multiple
            ? t('voting.limit_choices', { count: poll.max_choices })
            : t('voting.select_one')}
        </legend>
        {options.map((option) => (
          <label
            key={option.id}
            className="flex min-h-11 items-center gap-3 rounded-[10px] border border-divider px-3 py-2"
          >
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name="poll-option"
              checked={selected.includes(option.id)}
              className="size-5 shrink-0 accent-action"
              onChange={() => updateChoice(option.id)}
              disabled={
                multiple && selected.length >= poll.max_choices && !selected.includes(option.id)
              }
            />
            <span className="break-words">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!mutation.isPending) setConfirming(open);
        }}
      >
        <DialogTrigger asChild>
          <Button disabled={selected.length === 0}>{t('voting.review_choice')}</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('voting.confirm_title')}</DialogTitle>
            <DialogDescription>{t('voting.confirm_description')}</DialogDescription>
          </DialogHeader>
          <ul className="list-inside list-disc space-y-1">
            {options
              .filter(({ id }) => selected.includes(id))
              .map((option) => (
                <li className="break-words" key={option.id}>
                  {option.label}
                </li>
              ))}
          </ul>
          {mutation.error && (
            <Alert className="mt-3" variant="danger">
              {t(toAppError(mutation.error).messageKey)}
            </Alert>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline" disabled={mutation.isPending}>
                {t('voting.change_choice')}
              </Button>
            </DialogClose>
            <Button
              loading={mutation.isPending}
              onClick={() => {
                const nonce = requestId ?? crypto.randomUUID();
                setRequestId(nonce);
                mutation.mutate(nonce);
              }}
            >
              {t('voting.send_vote')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
