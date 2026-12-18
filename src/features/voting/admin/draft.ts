import { fromZonedTime } from 'date-fns-tz';
import type { Poll, SavePollArgs } from './api';

export type PollDraft = {
  title: string;
  description: string;
  type: Poll['type'];
  options: string[];
  maxChoices: string;
  audience: 'all' | 'rts';
  rtIds: string[];
  quorum: string;
  opensAt: string;
  closesAt: string;
  visibility: Poll['results_visibility'];
  autoOpen: boolean;
  meeting: string;
};

type DraftIssue = {
  field: 'title' | 'options' | 'maximum' | 'quorum' | 'opens' | 'closes' | 'audience';
  message: string;
};

export class PollDraftError extends Error {
  constructor(readonly issue: DraftIssue) {
    super(issue.message);
  }
}

export function preparePollDraft(
  id: string,
  draft: PollDraft,
  zone: string,
  now = Date.now(),
): SavePollArgs {
  const title = draft.title.trim();
  if ([...title].length < 5) {
    throw new PollDraftError({ field: 'title', message: 'title_short' });
  }
  const options = draft.options.map((option) => option.trim());
  if (
    options.length < 2 ||
    options.length > 10 ||
    (draft.type === 'yes_no' && options.length !== 2) ||
    options.some((option) => !option) ||
    new Set(options.map((option) => option.toLocaleLowerCase('id-ID'))).size !== options.length
  ) {
    throw new PollDraftError({ field: 'options', message: 'options_invalid' });
  }
  const maxChoices = draft.type === 'multiple_choice' ? Number(draft.maxChoices) : 1;
  if (!Number.isInteger(maxChoices) || maxChoices < 1 || maxChoices > options.length) {
    throw new PollDraftError({ field: 'maximum', message: 'maximum_invalid' });
  }
  const quorum = Number(draft.quorum);
  if (!draft.quorum.trim() || !Number.isInteger(quorum) || quorum < 0 || quorum > 100) {
    throw new PollDraftError({ field: 'quorum', message: 'quorum_invalid' });
  }
  if (draft.audience === 'rts' && !draft.rtIds.length) {
    throw new PollDraftError({ field: 'audience', message: 'audience_required' });
  }
  const opensAt = fromZonedTime(draft.opensAt, zone);
  const closesAt = fromZonedTime(draft.closesAt, zone);
  if (!Number.isFinite(opensAt.getTime())) {
    throw new PollDraftError({ field: 'opens', message: 'opens_required' });
  }
  if (!Number.isFinite(closesAt.getTime())) {
    throw new PollDraftError({ field: 'closes', message: 'closes_required' });
  }
  if (closesAt.getTime() <= Math.max(now, opensAt.getTime())) {
    throw new PollDraftError({ field: 'closes', message: 'schedule_invalid' });
  }
  return {
    p_id: id,
    p_title: title,
    p_description: draft.description.trim() || undefined,
    p_type: draft.type,
    p_options: options,
    p_max_choices: maxChoices,
    p_audience_rt_ids: draft.audience === 'all' ? [] : draft.rtIds,
    p_quorum_percent: quorum,
    p_opens_at: opensAt.toISOString(),
    p_closes_at: closesAt.toISOString(),
    p_results_visibility: draft.visibility,
    p_auto_open: draft.autoOpen,
    p_event_id: draft.meeting || undefined,
  };
}
