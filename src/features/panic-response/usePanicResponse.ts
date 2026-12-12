import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId } from 'react';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';
import {
  PANIC_PAGE_SIZE,
  readPanicIncident,
  readPanicIncidents,
  type PanicCursor,
} from './api';

const PANIC_REFRESH_MS = 5_000;

export function usePanicScope() {
  const { claims, session } = useAuth();
  return {
    estateId: claims?.estate_id,
    key: ['panic-response', claims?.estate_id, session?.user.id, claims?.claims_version, claims?.aal] as const,
  };
}

export function usePanicRealtime() {
  const { estateId } = usePanicScope();
  const client = useQueryClient();
  const channelId = useId();

  useEffect(() => {
    if (!estateId) return;
    const invalidate = () => void client.invalidateQueries({ queryKey: ['panic-response', estateId] });
    const channel = supabase.channel(`panic-response:${estateId}:${channelId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'panic_events',
        filter: `estate_id=eq.${estateId}`,
      }, invalidate)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') invalidate();
      });

    return () => { void supabase.removeChannel(channel); };
  }, [channelId, client, estateId]);
}

export function usePanicIncident(id: string) {
  const { estateId, key } = usePanicScope();
  return useQuery({
    queryKey: [...key, 'incident', id],
    queryFn: () => readPanicIncident(id),
    enabled: Boolean(estateId && id),
    gcTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.status === 'active' || state.data?.status === 'acknowledged' ? PANIC_REFRESH_MS : false,
    refetchIntervalInBackground: true,
  });
}

export function useOpenPanicIncidents() {
  const { estateId, key } = usePanicScope();
  return useQuery({
    queryKey: [...key, 'open'],
    queryFn: () => readPanicIncidents(null, true),
    enabled: Boolean(estateId),
    refetchInterval: PANIC_REFRESH_MS,
    refetchIntervalInBackground: true,
  });
}

export function usePanicHistory() {
  const { estateId, key } = usePanicScope();
  return useInfiniteQuery({
    queryKey: [...key, 'history'],
    queryFn: ({ pageParam }) => readPanicIncidents(pageParam, false),
    initialPageParam: null as PanicCursor | null,
    getNextPageParam: (page) => {
      const last = page.at(-1);
      return page.length === PANIC_PAGE_SIZE && last ? { id: last.id, triggered_at: last.triggered_at } : undefined;
    },
    enabled: Boolean(estateId),
  });
}
