import { z } from '@/lib/zod';
import type { Database, Tables } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export type Poll = Tables<'polls'>;
export type PollOption = Pick<Tables<'poll_options'>, 'id' | 'label'>;
type PollCommentRpc = Database['public']['Functions']['list_poll_comments'];
export type PollComment = PollCommentRpc['Returns'][number];
type DiscussionCursor = Pick<PollComment, 'id' | 'created_at'>;

const pollResultSchema = z.object({
  eligible_units: z.number(),
  voted_units: z.number(),
  participation_percent: z.number(),
  quorum_met: z.boolean(),
  options: z
    .array(
      z.object({
        id: z.uuid(),
        label: z.string(),
        votes: z.number(),
        percent: z.number().min(0).max(100),
      }),
    )
    .nullable(),
});
export type PollResults = z.infer<typeof pollResultSchema>;

export async function listResidentPolls(estateId: string) {
  const { data, error } = await supabase
    .from('polls')
    .select('id,title,type,status,opens_at,closes_at')
    .eq('estate_id', estateId)
    .neq('status', 'draft')
    .order('opens_at', { ascending: false })
    .limit(50);
  if (error) throw toAppError(error);
  return data;
}

export async function readPoll(estateId: string, id: string) {
  const [poll, options, vote] = await Promise.all([
    supabase.from('polls').select('*').eq('estate_id', estateId).eq('id', id).maybeSingle(),
    supabase
      .from('poll_options')
      .select('id,label')
      .eq('estate_id', estateId)
      .eq('poll_id', id)
      .order('sort_order'),
    supabase.rpc('my_vote_status', { p_poll_id: id }),
  ]);
  if (poll.error) throw toAppError(poll.error);
  if (options.error) throw toAppError(options.error);
  if (vote.error) throw toAppError(vote.error);
  return { poll: poll.data, options: options.data, vote: vote.data.at(0) };
}

export async function readPollResults(id: string) {
  const { data, error } = await supabase.rpc('get_poll_results', { p_poll_id: id });
  if (error) throw toAppError(error);
  return data === null ? null : pollResultSchema.parse(data);
}

export async function castVote(id: string, optionIds: string[], requestId: string) {
  const { error } = await supabase.rpc('cast_vote', {
    p_poll_id: id,
    p_option_ids: optionIds,
    p_client_request_id: requestId,
  });
  if (error) throw toAppError(error);
}

export async function listPollComments(id: string, after: DiscussionCursor | null) {
  const { data, error } = await supabase.rpc('list_poll_comments', {
    p_poll_id: id,
    p_after: after?.created_at,
    p_after_id: after?.id,
  });
  if (error) throw toAppError(error);
  const rows = data.slice(0, 50);
  const last = rows.at(-1);
  return {
    rows,
    next: data.length > 50 && last ? { id: last.id, created_at: last.created_at } : undefined,
  };
}

export async function addPollComment(id: string, body: string, parentId?: string) {
  const { error } = await supabase.rpc('add_poll_comment', {
    p_poll_id: id,
    p_body: body,
    p_parent_id: parentId,
  });
  if (error) throw toAppError(error);
}

export async function editPollComment(id: string, body: string) {
  const { error } = await supabase.rpc('edit_poll_comment', { p_comment_id: id, p_body: body });
  if (error) throw toAppError(error);
}

export async function flagPollComment(id: string) {
  const { error } = await supabase.rpc('flag_poll_comment', { p_comment_id: id });
  if (error) throw toAppError(error);
}

export async function hidePollComment(id: string, reason: string) {
  const { error } = await supabase.rpc('hide_poll_comment', { p_comment_id: id, p_reason: reason });
  if (error) throw toAppError(error);
}
