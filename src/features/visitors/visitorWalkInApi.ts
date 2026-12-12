import { formatInTimeZone } from 'date-fns-tz';
import type { Database } from '@/lib/database.types';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const visitorRequestFields = 'id, unit_id, visitor_name, visitor_type, purpose, vehicle_plate, status, decision_deadline_at, host_decision, units(label), visitor_watchlist(reason)';

export async function searchVisitorDestinations(search: string, signal: AbortSignal) {
  const { data, error } = await supabase.rpc('search_units', { p_query: search, p_limit: 20 }).abortSignal(signal);
  if (error) throw toAppError(error);
  return data;
}

export async function listVisitorRequests(estateId: string, unitIds: string[] | null, requestId?: string) {
  let query = supabase.from('visitor_logs').select(visitorRequestFields)
    .eq('estate_id', estateId)
    .is('pass_id', null)
    .not('decision_deadline_at', 'is', null);
  if (unitIds) {
    query = query.in('unit_id', unitIds);
    query = requestId
      ? query.or(`status.eq.awaiting_host,id.eq.${requestId}`)
      : query.eq('status', 'awaiting_host');
  }

  const { data, error } = await query.order('status').order('created_at', { ascending: false }).limit(30);
  if (error) throw toAppError(error);
  return data;
}

export type VisitorRequest = Awaited<ReturnType<typeof listVisitorRequests>>[number];

export async function uploadVisitorPhoto(estateId: string, file: File) {
  if (!['image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
    throw new AppError('INVALID_PHOTO', 'visitor_walk_in.invalid_photo');
  }
  const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
  const month = formatInTimeZone(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  const path = `${estateId}/${month}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('security-attendance').upload(path, file, { upsert: false });
  if (error) throw toAppError(error);
  return path;
}

export async function createWalkIn(input: Database['public']['Functions']['visitor_walk_in']['Args']) {
  const { data, error } = await supabase.rpc('visitor_walk_in', input);
  if (error) throw toAppError(error);
  return data;
}

export async function recordCourier(unitId: string, type: 'courier' | 'ride_hailing') {
  const { data, error } = await supabase.rpc('visitor_courier', { p_unit_id: unitId, p_type: type });
  if (error) throw toAppError(error);
  return data;
}

export async function decideVisitorAsHost(id: string, allow: boolean) {
  const { error } = await supabase.rpc('visitor_host_decide', {
    p_log_id: id,
    p_decision: allow ? 'approved' : 'rejected',
  });
  if (error) throw toAppError(error);
}

export async function decideVisitorAsSecurity(id: string, allow: boolean, note: string) {
  const { error } = await supabase.rpc('visitor_security_decide', {
    p_log_id: id,
    p_allow: allow,
    p_note: note,
  });
  if (error) throw toAppError(error);
}
