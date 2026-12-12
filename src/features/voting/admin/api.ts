import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type Poll = Database['public']['Tables']['polls']['Row'];
export type SavePollArgs = Database['public']['Functions']['save_poll']['Args'];
export type PollOperation =
  | { type: 'open' }
  | { type: 'close' | 'cancel'; reason: string }
  | { type: 'extend'; deadline: string };

export async function listAdminPolls(estate: string, status?: Poll['status'], before?: number) {
  let query = supabase.from('polls').select('*').eq('estate_id', estate);
  if (status) query = query.eq('status', status);
  const offset = before ?? 0;
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(offset, offset + 20);
  if (error) throw error;
  return { polls: data.slice(0, 20), hasMore: data.length > 20 };
}

export async function listPollOptionLabels(estate: string, pollId: string) {
  const { data, error } = await supabase
    .from('poll_options')
    .select('label')
    .eq('estate_id', estate)
    .eq('poll_id', pollId)
    .order('sort_order');
  if (error) throw error;
  return data.map(({ label }) => label);
}

export async function savePoll(args: SavePollArgs) {
  const { error } = await supabase.rpc('save_poll', args);
  if (error) throw error;
}

export async function updatePollStatus(id: string, operation: PollOperation) {
  const { error } = await (() => {
    switch (operation.type) {
      case 'open':
        return supabase.rpc('open_poll', { p_poll_id: id });
      case 'close':
        return supabase.rpc('close_poll_early', { p_poll_id: id, p_reason: operation.reason });
      case 'cancel':
        return supabase.rpc('cancel_poll', { p_poll_id: id, p_reason: operation.reason });
      case 'extend':
        return supabase.rpc('extend_poll', { p_poll_id: id, p_closes_at: operation.deadline });
    }
  })();
  if (error) throw error;
}

export function pollErrorKey(error: unknown, fallback: string) {
  const message = error && typeof error === 'object' && 'message' in error ? error.message : '';
  switch (message) {
    case 'common.forbidden':
      return 'common.forbidden';
    case 'voting.draft_required':
    case 'voting.invalid_poll':
    case 'voting.invalid_audience':
    case 'voting.cannot_open':
    case 'voting.reason_required':
    case 'voting.not_open':
    case 'voting.cannot_cancel':
    case 'voting.invalid_extension':
      return message.replace('voting.', 'voting_admin.');
    default:
      return fallback;
  }
}
