import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';
import {
  getNotificationPreferences,
  getUnreadNotificationsCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  upsertNotificationPreference,
  type NotificationCursor,
  type NotificationRow,
} from './api';

export const NOTIFICATION_KEYS = {
  all: ['notifications'] as const,
  list: (unreadOnly: boolean) => ['notifications', 'list', { unreadOnly }] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  preferences: ['notifications', 'preferences'] as const,
};

export function useNotificationsRealtime() {
  const { session, refresh } = useAuth();
  const userId = session?.user.id ?? null;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          void queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all });
          const next = payload.new as Partial<NotificationRow> | undefined;
          if (next?.title) {
            toast.info(next.title, {
              description: next.body,
            });
          }
          if ((next?.data as { refresh_claims?: boolean } | undefined)?.refresh_claims) {
            void refresh();
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient, refresh, userId]);
}

export function useUnreadNotificationsCount() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  return useQuery({
    queryKey: NOTIFICATION_KEYS.unreadCount,
    queryFn: getUnreadNotificationsCount,
    enabled: Boolean(userId),
    staleTime: 30_000,
  });
}

export function useNotificationsList(unreadOnly = false) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  return useInfiniteQuery({
    queryKey: NOTIFICATION_KEYS.list(unreadOnly),
    queryFn: ({ pageParam }) => listNotifications(unreadOnly, pageParam),
    initialPageParam: null as NotificationCursor | null,
    getNextPageParam: (page) => page.next,
    enabled: Boolean(userId),
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.all });
    },
  });
}

export function useNotificationPreferences() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  return useQuery({
    queryKey: NOTIFICATION_KEYS.preferences,
    queryFn: getNotificationPreferences,
    enabled: Boolean(userId),
  });
}

export function useUpdateNotificationPreference() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ category, pushEnabled }: { category: string; pushEnabled: boolean }) => {
      if (!userId) throw new Error('auth.required');
      await upsertNotificationPreference(userId, category, pushEnabled);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: NOTIFICATION_KEYS.preferences });
    },
  });
}
