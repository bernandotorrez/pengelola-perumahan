import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { DEFAULT_EVENT_TIMEZONE } from './calendar';

type Tables = Database['public']['Tables'];
type Enums = Database['public']['Enums'];

export type EventRow = Tables['events']['Row'];
export type EventSeriesRow = Tables['event_series']['Row'];
export type EventFields = Omit<Tables['events']['Insert'], 'estate_id' | 'kind' | 'id'>;
export type SeriesFields = Omit<Tables['event_series']['Insert'], 'estate_id' | 'kind' | 'id'>;
export type EventCategory = Enums['event_category'];
export type SeriesFrequency = Enums['series_frequency'];
export type RsvpStatus = Enums['rsvp_status'];

export const COMMUNITY_CATEGORIES = [
  'sports',
  'gathering',
  'religious',
  'social',
  'community_service',
  'celebration',
  'education',
  'other',
] satisfies EventCategory[];

export const POSTER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const POSTER_MAX_BYTES = 2 * 1024 * 1024;

export async function getEventTimezone(estate: string) {
  const { data, error } = await supabase
    .from('estates')
    .select('timezone')
    .eq('id', estate)
    .single();
  if (error) throw error;
  return data.timezone || DEFAULT_EVENT_TIMEZONE;
}

export async function listEvents(
  estate: string,
  options: {
    from?: string;
    before?: string;
    activeOnly?: boolean;
    kind?: EventRow['kind'];
    limit?: number;
  } = {},
) {
  let query = supabase
    .from('events')
    .select('*')
    .eq('estate_id', estate)
    .eq('kind', options.kind ?? 'community_activity');
  if (options.from) query = query.gte('start_at', options.from);
  if (options.before) query = query.lt('start_at', options.before);
  if (options.activeOnly) query = query.eq('status', 'scheduled');
  const { data, error } = await query
    .order('start_at', { ascending: options.activeOnly ?? false })
    .limit(options.limit ?? 150);
  if (error) throw error;
  return data;
}

export async function getEvent(estate: string, id: string) {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('estate_id', estate)
    .eq('id', id)
    .maybeSingle();
  if (error?.code === '22P02') return null;
  if (error) throw error;
  return data;
}

export async function listEventSeries(estate: string) {
  const { data, error } = await supabase
    .from('event_series')
    .select('*')
    .eq('estate_id', estate)
    .order('starts_on', { ascending: false });
  if (error) throw error;
  return data;
}

export async function listEventRts(estate: string) {
  const { data, error } = await supabase
    .from('rts')
    .select('id,number')
    .eq('estate_id', estate)
    .order('number');
  if (error) throw error;
  return data;
}

async function uploadPoster(estate: string, id: string, file: File) {
  if (!POSTER_TYPES.includes(file.type) || file.size > POSTER_MAX_BYTES)
    throw new Error('events.poster_invalid');
  const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.slice('image/'.length);
  const path = estate + '/events/' + id + '/' + crypto.randomUUID() + '.' + ext;
  const { error } = await supabase.storage.from('media').upload(path, file);
  if (error) throw error;
  return path;
}

export async function getPosterUrl(path: string) {
  const { data, error } = await supabase.storage.from('media').createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

export async function saveEvent(
  estate: string,
  id: string | undefined,
  fields: EventFields,
  poster?: File,
  kind: EventRow['kind'] = 'community_activity',
) {
  const entity = id ?? crypto.randomUUID();
  const path = poster ? await uploadPoster(estate, entity, poster) : undefined;
  const edits = { ...fields, poster_path: path ?? fields.poster_path };
  const { data, error } = id
    ? await supabase
        .from('events')
        .update(edits)
        .eq('estate_id', estate)
        .eq('id', id)
        .eq('kind', kind)
        .select('id')
        .single()
    : await supabase
        .from('events')
        .insert({ ...edits, id: entity, estate_id: estate, kind })
        .select('id')
        .single();
  if (error) {
    if (path) await supabase.storage.from('media').remove([path]);
    throw error;
  }
  return data.id;
}

export async function saveSeries(
  estate: string,
  id: string | undefined,
  fields: SeriesFields,
  poster?: File,
) {
  const entity = id ?? crypto.randomUUID();
  const path = poster ? await uploadPoster(estate, entity, poster) : undefined;
  const edits = { ...fields, poster_path: path ?? fields.poster_path };
  const { error } = id
    ? await supabase
        .from('event_series')
        .update(edits)
        .eq('estate_id', estate)
        .eq('id', id)
        .select('id')
        .single()
    : await supabase
        .from('event_series')
        .insert({ ...edits, id: entity, estate_id: estate, kind: 'community_activity' })
        .select('id')
        .single();
  if (error) {
    if (path) await supabase.storage.from('media').remove([path]);
    throw error;
  }
}

export async function cancelEvent(estate: string, id: string, reason: string) {
  const { error } = await supabase
    .from('events')
    .update({ status: 'cancelled', cancel_reason: reason })
    .eq('estate_id', estate)
    .eq('id', id)
    .eq('status', 'scheduled')
    .select('id')
    .single();
  if (error) throw error;
}

export async function stopEventSeries(estate: string, id: string) {
  const { error } = await supabase
    .from('event_series')
    .update({ is_active: false })
    .eq('estate_id', estate)
    .eq('id', id)
    .eq('is_active', true)
    .select('id')
    .single();
  if (error) throw error;
}

export async function getEventRsvp(estate: string, id: string, user: string) {
  const [mine, count] = await Promise.all([
    supabase
      .from('event_attendees')
      .select('rsvp,invited')
      .eq('event_id', id)
      .eq('estate_id', estate)
      .eq('user_id', user)
      .maybeSingle(),
    supabase.rpc('get_event_rsvp_count', { p_event_id: id }),
  ]);
  if (mine.error) throw mine.error;
  if (count.error) throw count.error;
  return { own: mine.data, count: count.data };
}

export async function setEventRsvp(id: string, value: RsvpStatus) {
  const { error } = await supabase.rpc('rsvp_event', { p_event_id: id, p_status: value });
  if (error) throw error;
}
