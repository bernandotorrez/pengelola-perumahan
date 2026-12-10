import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';

export async function getHomeIdentity(estateId: string, userId: string, unitIds: string[]) {
  const [profile, units] = await Promise.all([
    supabase
      .from('profiles')
      .select('full_name')
      .eq('estate_id', estateId)
      .eq('id', userId)
      .single(),
    unitIds.length
      ? supabase
          .from('units')
          .select('id, label, rts(number)')
          .eq('estate_id', estateId)
          .in('id', unitIds)
          .order('label')
          .limit(1)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (profile.error) throw profile.error;
  if (units.error) throw units.error;
  return { name: profile.data.full_name, unit: units.data?.[0] };
}

export async function getCurrentIpl(estateId: string, unitId: string, period: string) {
  const { data, error } = await supabase
    .from('bills')
    .select('amount, due_date, status')
    .eq('estate_id', estateId)
    .eq('unit_id', unitId)
    .eq('bill_type', 'ipl')
    .eq('period', period)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getRecentAnnouncements(estateId: string) {
  const { data, error } = await supabase
    .from('announcements')
    .select('id, title, category, is_pinned, published_at, created_at')
    .eq('estate_id', estateId)
    .eq('status', 'published')
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order('is_pinned', { ascending: false })
    .order('published_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(3);
  if (error) throw error;
  return data;
}

export function useSecurityPostPhone() {
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  return useQuery({
    queryKey: ['estate-settings', estateId, 'security-post-phone'],
    enabled: Boolean(estateId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('estate_settings')
        .select('security_post_phone')
        .eq('estate_id', estateId)
        .maybeSingle();
      if (error) throw error;
      return data?.security_post_phone ?? null;
    },
  });
}
