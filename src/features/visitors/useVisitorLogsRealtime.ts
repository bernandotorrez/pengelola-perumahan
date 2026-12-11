import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from '@/lib/supabase';

export function useVisitorLogsRealtime(estateId: string, userId: string | undefined) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!estateId || !userId) return;
    const channel = supabase.channel(`visitor-logs:${estateId}:${userId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'visitor_logs',
        filter: `estate_id=eq.${estateId}`,
      }, () => {
        void queryClient.invalidateQueries({ queryKey: ['visitor-requests', estateId] });
        void queryClient.invalidateQueries({ queryKey: ['visitors-inside', estateId] });
        void queryClient.invalidateQueries({ queryKey: ['visitor-history', estateId] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [estateId, queryClient, userId]);
}
