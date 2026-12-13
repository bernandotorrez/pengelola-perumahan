import type { PopulationStatsPayload } from '@/features/residents/PopulationStatsPage';
import { listEvents, type EventRow } from '@/features/events/api';
import { supabase } from '@/lib/supabase';
import { parseAdminSummary, type AdminSummary } from './adminDashboardModel';

/** Name for the greeting and the estate name for the header. Both are plain columns the user may read. */
export async function getAdminIdentity(estateId: string, userId: string) {
  const [profile, estate] = await Promise.all([
    supabase.from('profiles').select('full_name').eq('estate_id', estateId).eq('id', userId).single(),
    supabase.from('estates').select('name').eq('id', estateId).maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  if (estate.error) throw estate.error;
  return { name: profile.data.full_name, estateName: estate.data?.name ?? null };
}

/** Counts for reports, tickets, panic, visitors and guards in one call; sections the role may not read are null. */
export async function getAdminDashboardSummary(): Promise<AdminSummary> {
  const { data, error } = await supabase.rpc('get_admin_dashboard_summary');
  if (error) throw error;
  return parseAdminSummary(data);
}

/** Estate-wide (or RT scoped for ketua_rt) population aggregate: no names, no identity data. */
export async function getDashboardPopulation(): Promise<PopulationStatsPayload> {
  const { data, error } = await supabase.rpc('get_population_stats');
  if (error) throw error;
  return data as unknown as PopulationStatsPayload;
}

export const LATEST_ANNOUNCEMENTS_LIMIT = 5;

export async function getLatestAnnouncements(estateId: string) {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, category, is_pinned, published_at, created_at')
    .eq('estate_id', estateId)
    .eq('status', 'published')
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order('is_pinned', { ascending: false })
    .order('published_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(LATEST_ANNOUNCEMENTS_LIMIT);
  if (error) throw error;
  return data;
}

export const AGENDA_FETCH_LIMIT = 20;
export const AGENDA_SHOW = 5;

export type AgendaKind = 'meeting' | 'event';

export interface AgendaItem {
  id: string;
  kind: AgendaKind;
  title: string;
  startAt: string;
  location: string | null;
}

const toAgenda = (kind: AgendaKind) => (row: EventRow): AgendaItem => ({
  id: row.id,
  kind,
  title: row.title,
  startAt: row.start_at,
  location: row.location,
});

/** Upcoming scheduled events of one kind, soonest first (RLS decides which ones the role may read). */
export async function getUpcomingAgenda(estateId: string, kind: AgendaKind): Promise<AgendaItem[]> {
  const rows = await listEvents(estateId, {
    kind: kind === 'meeting' ? 'board_meeting' : 'community_activity',
    from: new Date().toISOString(),
    activeOnly: true,
    limit: AGENDA_FETCH_LIMIT,
  });
  return rows.map(toAgenda(kind));
}

/** Meetings and activities merged by start time. */
export function mergeAgenda(...lists: Array<AgendaItem[] | undefined>): AgendaItem[] {
  return lists
    .flatMap((list) => list ?? [])
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
}
