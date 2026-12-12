import type { Database } from '@/lib/database.types';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type PanicFunctions = Database['public']['Functions'];
export type PanicIncident = PanicFunctions['get_panic_event']['Returns'][number];
export type PanicListItem = PanicFunctions['list_panic_events']['Returns'][number];
export type PanicCursor = Pick<PanicListItem, 'triggered_at' | 'id'>;
export type PanicAction =
  | { kind: 'acknowledge' }
  | { kind: 'help' }
  | { kind: 'resolve'; outcome: 'resolved' | 'false_alarm'; note: string };

export const PANIC_PAGE_SIZE = 25;
export const PANIC_MAP_URL_TTL = 300;

export async function readPanicIncidents(before: PanicCursor | null, openOnly: boolean) {
  const { data, error } = await supabase.rpc('list_panic_events', {
    p_before: before?.triggered_at,
    p_before_id: before?.id,
    p_limit: PANIC_PAGE_SIZE,
    p_open_only: openOnly,
  });
  if (error) throw toAppError(error);
  return data ?? [];
}

export async function readPanicIncident(id: string) {
  const { data, error } = await supabase.rpc('get_panic_event', { p_id: id }).maybeSingle();
  if (error) throw toAppError(error);
  if (!data) throw new AppError('NOT_FOUND', 'panicResponder.not_found');
  return data;
}

export async function updatePanicIncident(id: string, action: PanicAction) {
  const request = action.kind === 'acknowledge'
    ? supabase.rpc('acknowledge_panic', { p_id: id })
    : action.kind === 'help'
      ? supabase.rpc('join_panic_response', { p_id: id })
      : supabase.rpc('resolve_panic', { p_id: id, p_outcome: action.outcome, p_note: action.note });
  const { error } = await request;
  if (error) throw toAppError(error);
}

export async function markPanicSeen(id: string) {
  const { error } = await supabase.rpc('mark_panic_seen', { p_id: id });
  if (error) throw toAppError(error);
}

export async function readPanicMapUrl(path: string) {
  const { data, error } = await supabase.storage.from('media').createSignedUrl(path, PANIC_MAP_URL_TTL);
  if (error) throw toAppError(error);
  return data.signedUrl;
}
