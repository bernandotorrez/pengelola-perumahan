import { supabase } from '@/lib/supabase';
import type { Database } from '@/lib/database.types';

export type NotificationRow = Database['public']['Tables']['notifications']['Row'];
export type NotificationPreferenceRow = Database['public']['Tables']['notification_preferences']['Row'];

export const NOTIFICATION_PAGE_SIZE = 5;

/** Position of the last notification already shown; the next page continues after it. */
export interface NotificationCursor {
  created_at: string;
  id: string;
}

export interface NotificationPage {
  rows: NotificationRow[];
  next: NotificationCursor | null;
}

/**
 * Five notifications after the cursor, newest first. The cursor is (created_at, id) rather than an offset, so
 * a notification that arrives while the list is open never shifts rows into the next page twice.
 */
export async function listNotifications(
  unreadOnly = false,
  cursor: NotificationCursor | null = null,
): Promise<NotificationPage> {
  let query = supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(NOTIFICATION_PAGE_SIZE + 1);

  if (unreadOnly) {
    query = query.is('read_at', null);
  }
  if (cursor) {
    query = query.or(
      `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`,
    );
  }

  const { data, error } = await query;
  if (error) throw error;

  const fetched = data ?? [];
  const rows = fetched.slice(0, NOTIFICATION_PAGE_SIZE);
  const last = rows[rows.length - 1];
  const hasMore = fetched.length > NOTIFICATION_PAGE_SIZE;
  return { rows, next: hasMore && last ? { created_at: last.created_at, id: last.id } : null };
}

export async function getUnreadNotificationsCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);

  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.rpc('mark_notification_read', { p_id: id });
  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<number> {
  const { data, error } = await supabase.rpc('mark_all_notifications_read');
  if (error) throw error;
  return data ?? 0;
}

export async function getNotificationPreferences(): Promise<NotificationPreferenceRow[]> {
  const { data, error } = await supabase
    .from('notification_preferences')
    .select('user_id, category, push_enabled');
  if (error) throw error;
  return data ?? [];
}

export async function upsertNotificationPreference(
  userId: string,
  category: string,
  pushEnabled: boolean,
): Promise<void> {
  const { error } = await supabase.from('notification_preferences').upsert(
    {
      user_id: userId,
      category,
      push_enabled: pushEnabled,
    },
    { onConflict: 'user_id,category' },
  );
  if (error) throw error;
}
