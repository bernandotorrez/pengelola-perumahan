import { supabase } from '@/lib/supabase';
import type { Database } from '@/lib/database.types';

export type NotificationRow = Database['public']['Tables']['notifications']['Row'];
export type NotificationPreferenceRow = Database['public']['Tables']['notification_preferences']['Row'];

export async function listNotifications(unreadOnly = false): Promise<NotificationRow[]> {
  let query = supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(100);

  if (unreadOnly) {
    query = query.is('read_at', null);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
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
