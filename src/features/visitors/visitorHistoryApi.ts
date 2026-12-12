import type { Tables } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const PAGE_SIZE = 20;
type Cursor = Pick<Tables<'visitor_logs'>, 'id' | 'created_at'>;
type WatchlistValues = Pick<Tables<'visitor_watchlist'>, 'name' | 'vehicle_plate' | 'reason' | 'is_active'>;

export async function readVisitorHistory(estateId: string, unitIds: string[] | null, before: Cursor | null) {
  let query = supabase.from('visitor_logs')
    .select('id, visitor_name, visitor_type, status, check_in_at, check_out_at, created_at, anonymized_at, units(label)')
    .eq('estate_id', estateId).order('created_at', { ascending: false }).order('id', { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (unitIds) query = query.in('unit_id', unitIds);
  if (before) {
    query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
  }
  const { data, error } = await query;
  if (error) throw toAppError(error);
  const rows = data.slice(0, PAGE_SIZE);
  const last = rows.at(-1);
  const next = data.length > PAGE_SIZE && last ? { id: last.id, created_at: last.created_at } : undefined;
  return { rows, next };
}

export async function readVisitorWatchlist(estateId: string) {
  const { data, error } = await supabase.from('visitor_watchlist')
    .select('id,name,vehicle_plate,reason,is_active')
    .eq('estate_id', estateId).order('is_active', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw toAppError(error);
  return data;
}

export type WatchlistEntry = Awaited<ReturnType<typeof readVisitorWatchlist>>[number];

export async function saveWatchlistEntry(estateId: string, id: string | undefined, values: WatchlistValues) {
  const table = supabase.from('visitor_watchlist');
  const update = id ? table.update(values).eq('estate_id', estateId).eq('id', id)
    : table.insert({ ...values, estate_id: estateId });
  const { error } = await update.select('id').single();
  if (error) throw toAppError(error);
}
