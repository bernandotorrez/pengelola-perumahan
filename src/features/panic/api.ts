import { z } from '@/lib/zod';
import type { Database } from '@/lib/database.types';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const panicResult = z.object({ id: z.uuid(), cancel_window_ends_at: z.string(), security_phone: z.string().nullable() });

export type PanicType = Database['public']['Enums']['panic_type'];

export async function sendEmergency(
  requestId: string,
  unitId: string | undefined,
  location: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'accuracy'> | undefined,
) {
  if (!navigator.onLine) throw new AppError('OFFLINE', 'residentEmergency.offline');
  const { data, error } = await supabase.rpc('trigger_panic', {
    p_client_request_id: requestId,
    p_unit_id: unitId,
    p_lat: location?.latitude,
    p_lng: location?.longitude,
    p_accuracy: location?.accuracy,
  });
  if (error) throw error;
  return panicResult.parse(data);
}

export async function searchEmergencyUnits(query: string) {
  const { data, error } = await supabase.rpc('search_units', { p_query: query, p_limit: 10 });
  if (error) throw error;
  return data;
}

export async function getEmergencyStatus(id: string) {
  const { data, error } = await supabase.rpc('get_panic_event', { p_id: id }).single();
  if (error) throw error;
  return data;
}

export async function getMyEmergencyEvents(estateId: string, userId: string) {
  const { data, error } = await supabase
    .from('panic_events')
    .select('id, type, status, triggered_at')
    .eq('estate_id', estateId)
    .eq('triggered_by', userId)
    .order('triggered_at', { ascending: false })
    .limit(10);
  if (error) throw error;
  return data;
}

type EventAction = { type: 'category'; category: PanicType } | { type: 'cancel'; reason?: string } | { type: 'help' };

export async function updateEmergency(id: string, action: EventAction) {
  if (!navigator.onLine) throw new AppError('OFFLINE', 'residentEmergency.offline');
  const result = action.type === 'category'
    ? await supabase.rpc('set_panic_type', { p_id: id, p_type: action.category })
    : action.type === 'cancel'
      ? await supabase.rpc('cancel_panic', { p_id: id, p_reason: action.reason })
      : await supabase.rpc('join_panic_response', { p_id: id });
  if (result.error) throw result.error;
}
