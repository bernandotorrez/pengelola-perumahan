import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from '@/components/icons';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { localDateTime } from '@/features/events/calendar';
import { pollErrorKey, savePoll, type Poll } from './api';
import { PollDraftError, preparePollDraft, type PollDraft } from './draft';

export const pollSelectClass =
  'sp-field';
export const pollTypes = ['single_choice', 'multiple_choice', 'yes_no'] as const;

type Props = {
  poll?: Poll;
  options?: string[];
  zone: string;
  rts: { id: string; number: number }[];
  allAllowed: boolean;
  meetings: { id: string; title: string; start_at: string }[];
  meetingsFailed: boolean;
  onSave: () => void;
};

function makeDraft(
  poll: Poll | undefined,
  options: string[] | undefined,
  zone: string,
  allAllowed: boolean,
): PollDraft {
  const now = Date.now();
  return {
    title: poll?.title ?? '',
    description: poll?.description_md ?? '',
    type: poll?.type ?? 'single_choice',
    options: options ?? ['', ''],
    maxChoices: String(poll?.max_choices ?? 2),
    audience: (poll ? poll.audience_rt_ids.length === 0 : allAllowed) ? 'all' : 'rts',
    rtIds: poll?.audience_rt_ids ?? [],
    quorum: String(poll?.quorum_percent ?? 50),
    opensAt: localDateTime(poll?.opens_at ?? new Date(now + 3_600_000).toISOString(), zone),
    closesAt: localDateTime(poll?.closes_at ?? new Date(now + 86_400_000).toISOString(), zone),
    visibility: poll?.results_visibility ?? 'after_close',
    autoOpen: poll?.auto_open ?? true,
    meeting: poll?.event_id ?? '',
  };
}

export function PollDraftForm({
  poll,
  options,
  zone,
  rts,
  allAllowed,
  meetings,
  meetingsFailed,
  onSave,
}: Props) {
  const { t } = useTranslation();
  const [id] = useState(() => poll?.id ?? crypto.randomUUID());
  const [draft, setDraft] = useState(() => makeDraft(poll, options, zone, allAllowed));
  const save = useMutation({ mutationFn: savePoll, onSuccess: onSave, networkMode: 'always' });
  const [validation, setValidation] = useState<PollDraftError['issue']>();

  function change<Key extends keyof PollDraft>(key: Key, value: PollDraft[Key]) {
    setValidation(undefined);
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateType(value: string) {
    const type = pollTypes.find((item) => item === value);
    if (!type) return;
    setValidation(undefined);
    setDraft((current) => ({
      ...current,
      type,
      options: type === 'yes_no' ? [t('voting_admin.yes'), t('voting_admin.no')] : current.options,
    }));
  }

  function moveOption(index: number, target: number) {
    const moved = [...draft.options];
    const [item] = moved.splice(index, 1);
    if (item === undefined) return;
    moved.splice(target, 0, item);
    change('options', moved);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const form = event.currentTarget;
    try {
      const permitted = {
        ...draft,
        rtIds: draft.rtIds.filter((id) => rts.some((rt) => rt.id === id)),
      };
      const payload = preparePollDraft(id, permitted, zone);
      if (poll && draft.opensAt === localDateTime(poll.opens_at, zone))
        payload.p_opens_at = poll.opens_at;
      if (poll && draft.closesAt === localDateTime(poll.closes_at, zone))
        payload.p_closes_at = poll.closes_at;
      save.mutate(payload);
    } catch (error) {
      if (!(error instanceof PollDraftError)) throw error;
      setValidation(error.issue);
      const field = form.elements.namedItem(error.issue.field);
      if (field instanceof HTMLElement) field.focus();
    }
  }

  const fieldError = (field: string) =>
    validation?.field === field ? (
      <p id={'vote-error-' + field} className="text-sm text-danger-text">
        {t('voting_admin.' + validation.message)}
      </p>
    ) : null;
  const errorProps = (field: string) => ({
    'aria-invalid': validation?.field === field || undefined,
    'aria-describedby': validation?.field === field ? 'vote-error-' + field : undefined,
  });
  const format = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: zone });
  const unavailableMeeting = draft.meeting && !meetings.some((item) => item.id === draft.meeting);

  return (
    <form noValidate onSubmit={submit}>
      <fieldset disabled={save.isPending} className="min-w-0 space-y-5">
        <div className="block space-y-1 text-sm font-semibold">
          <label className="block">
            <span>{t('voting_admin.title')}</span>
            <Input
              name="title"
              required
              maxLength={160}
              value={draft.title}
              onChange={(e) => change('title', e.target.value)}
              {...errorProps('title')}
            />
          </label>
          {fieldError('title')}
        </div>
        <label className="block space-y-1 text-sm font-semibold">
          <span>{t('voting_admin.description')}</span>
          <Textarea
            maxLength={8000}
            value={draft.description}
            onChange={(e) => change('description', e.target.value)}
          />
        </label>
        <label className="block space-y-1 text-sm font-semibold">
          <span>{t('voting_admin.type')}</span>
          <select
            className={pollSelectClass}
            value={draft.type}
            onChange={(e) => updateType(e.target.value)}
          >
            {pollTypes.map((type) => (
              <option key={type} value={type}>
                {t('voting_admin.types.' + type)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-1 text-sm font-semibold">{t('voting_admin.options')}</legend>
          {draft.type === 'yes_no' ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {draft.options.map((option, index) => (
                <li key={index}>{option}</li>
              ))}
            </ul>
          ) : (
            draft.options.map((option, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <Input
                  className="min-w-0 flex-1 basis-32"
                  name={index === 0 ? 'options' : 'option-' + index}
                  aria-label={t('voting_admin.option', { number: index + 1 })}
                  required
                  maxLength={200}
                  value={option}
                  onChange={(e) =>
                    change(
                      'options',
                      draft.options.map((item, position) =>
                        position === index ? e.target.value : item,
                      ),
                    )
                  }
                  {...errorProps('options')}
                />
                <div className="flex shrink-0 gap-1">
                  <Button
                    className="w-11 px-0"
                    variant="ghost"
                    aria-label={t('voting_admin.move_up', { number: index + 1 })}
                    disabled={index === 0}
                    onClick={() => moveOption(index, index - 1)}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    className="w-11 px-0"
                    variant="ghost"
                    aria-label={t('voting_admin.move_down', { number: index + 1 })}
                    disabled={index === draft.options.length - 1}
                    onClick={() => moveOption(index, index + 1)}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    className="w-11 px-0"
                    variant="ghost"
                    aria-label={t('voting_admin.remove_option', { number: index + 1 })}
                    disabled={draft.options.length <= 2}
                    onClick={() =>
                      change(
                        'options',
                        draft.options.filter((_, position) => position !== index),
                      )
                    }
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))
          )}
          {fieldError('options')}
          {draft.type !== 'yes_no' && draft.options.length < 10 && (
            <Button variant="outline" onClick={() => change('options', [...draft.options, ''])}>
              <Plus className="mr-1 inline size-4" aria-hidden="true" />
              {t('voting_admin.add_option')}
            </Button>
          )}
        </fieldset>
        {draft.type === 'multiple_choice' && (
          <div className="block space-y-1 text-sm font-semibold">
            <label className="block">
              <span>{t('voting_admin.maximum')}</span>
              <Input
                name="maximum"
                type="number"
                required
                min={1}
                max={draft.options.length}
                value={draft.maxChoices}
                onChange={(e) => change('maxChoices', e.target.value)}
                {...errorProps('maximum')}
              />
            </label>
            {fieldError('maximum')}
          </div>
        )}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-semibold">{t('voting_admin.audience')}</legend>
          {allAllowed && (
            <select
              className={pollSelectClass}
              aria-label={t('voting_admin.audience')}
              value={draft.audience}
              onChange={(e) => change('audience', e.target.value === 'all' ? 'all' : 'rts')}
            >
              <option value="all">{t('voting_admin.all_homes')}</option>
              <option value="rts">{t('voting_admin.selected_rts')}</option>
            </select>
          )}
          {draft.audience === 'rts' && (
            <div className="flex flex-wrap gap-x-4">
              {rts.map((rt, index) => (
                <label
                  key={rt.id}
                  className="focus-within:sp-focus inline-flex min-h-11 items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-5 accent-action"
                    name={index === 0 ? 'audience' : 'rt-' + rt.id}
                    checked={draft.rtIds.includes(rt.id)}
                    onChange={(e) =>
                      change(
                        'rtIds',
                        e.target.checked
                          ? [...draft.rtIds, rt.id]
                          : draft.rtIds.filter((id) => id !== rt.id),
                      )
                    }
                    {...errorProps('audience')}
                  />
                  {t('voting_admin.rt', { number: rt.number })}
                </label>
              ))}
            </div>
          )}
          {fieldError('audience')}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="block space-y-1 text-sm font-semibold">
            <label className="block">
              <span>{t('voting_admin.quorum')}</span>
              <Input
                name="quorum"
                type="number"
                required
                min={0}
                max={100}
                value={draft.quorum}
                onChange={(e) => change('quorum', e.target.value)}
                {...errorProps('quorum')}
              />
            </label>
            {fieldError('quorum')}
          </div>
          <label className="block space-y-1 text-sm font-semibold">
            <span>{t('voting_admin.visibility')}</span>
            <select
              className={pollSelectClass}
              value={draft.visibility}
              onChange={(e) =>
                change('visibility', e.target.value === 'live' ? 'live' : 'after_close')
              }
            >
              <option value="after_close">{t('voting_admin.after_close')}</option>
              <option value="live">{t('voting_admin.live')}</option>
            </select>
          </label>
        </div>
        <fieldset className="min-w-0 space-y-2">
          <legend className="mb-1 text-sm font-semibold">
            {t('voting_admin.schedule', { zone })}
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1 text-sm font-semibold">
              <label className="block">
                <span>{t('voting_admin.opens')}</span>
                <Input
                  name="opens"
                  type="datetime-local"
                  required
                  value={draft.opensAt}
                  onChange={(e) => change('opensAt', e.target.value)}
                  {...errorProps('opens')}
                />
              </label>
              {fieldError('opens')}
            </div>
            <div className="min-w-0 space-y-1 text-sm font-semibold">
              <label className="block">
                <span>{t('voting_admin.closes')}</span>
                <Input
                  name="closes"
                  type="datetime-local"
                  required
                  value={draft.closesAt}
                  onChange={(e) => change('closesAt', e.target.value)}
                  {...errorProps('closes')}
                />
              </label>
              {fieldError('closes')}
            </div>
          </div>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-5 accent-action"
              checked={draft.autoOpen}
              onChange={(e) => change('autoOpen', e.target.checked)}
            />
            {t('voting_admin.auto_open')}
          </label>
        </fieldset>
        <label className="block space-y-1 text-sm font-semibold">
          <span>{t('voting_admin.meeting')}</span>
          <select
            className={pollSelectClass}
            value={draft.meeting}
            onChange={(e) => change('meeting', e.target.value)}
          >
            <option value="">{t('voting_admin.no_meeting')}</option>
            {unavailableMeeting && (
              <option value={draft.meeting}>{t('voting_admin.linked_meeting')}</option>
            )}
            {meetings.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} · {format.format(new Date(item.start_at))}
              </option>
            ))}
          </select>
          {meetingsFailed && (
            <span className="block text-sm font-normal text-text-muted">
              {t('voting_admin.meetings_error')}
            </span>
          )}
        </label>
      </fieldset>
      {validation && (
        <p role="alert" className="mt-4 text-sm text-danger-text">
          {t('voting_admin.' + validation.message)}
        </p>
      )}
      {save.isError && (
        <Alert
          className="mt-4"
          variant="danger"
          title={t(pollErrorKey(save.error, 'voting_admin.save_error'))}
        />
      )}
      <DialogFooter>
        <Button type="submit" loading={save.isPending}>
          {t('voting_admin.save')}
        </Button>
      </DialogFooter>
    </form>
  );
}
