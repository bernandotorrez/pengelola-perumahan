import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { supabase } from '@/lib/supabase';
import { pickIplToPay } from './pickIplToPay';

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

/** Incidental levies (HUT RI, Maulid, a gate repair) this house still has to pay, oldest due date first. */
export async function getOpenLevyBills(estateId: string, unitId: string) {
  const { data, error } = await supabase
    .from('bills')
    .select('id, description, amount, due_date')
    .eq('estate_id', estateId)
    .eq('unit_id', unitId)
    .eq('bill_type', 'levy')
    .eq('status', 'unpaid')
    .order('due_date', { ascending: true })
    .limit(5);
  if (error) throw error;
  return data ?? [];
}

/** The IPL bill to show on the home card: see pickIplToPay. */
export async function getCurrentIpl(estateId: string, unitId: string, period: string) {
  const { data, error } = await supabase
    .from('bills')
    .select('amount, due_date, status, period, is_advance')
    .eq('estate_id', estateId)
    .eq('unit_id', unitId)
    .eq('bill_type', 'ipl')
    .or(`status.eq.unpaid,period.eq.${period}`)
    .order('period', { ascending: true })
    .limit(60);
  if (error) throw error;
  return pickIplToPay(data ?? [], period);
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
  const cacheKey = `wk:security-post-phone:${estateId}`;
  return useQuery({
    queryKey: ['estate-settings', estateId, 'security-post-phone', cacheKey],
    enabled: Boolean(estateId),
    initialData: () => {
      if (!estateId) return undefined;
      try {
        return localStorage.getItem(cacheKey) ?? undefined;
      } catch {
        return undefined;
      }
    },
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('estate_settings')
        .select('security_post_phone')
        .eq('estate_id', estateId)
        .maybeSingle();
      if (error) throw error;
      const phone = data?.security_post_phone ?? null;
      try {
        if (phone) localStorage.setItem(cacheKey, phone);
        else localStorage.removeItem(cacheKey);
      } catch {
        // The current result is still available when browser storage is unavailable.
      }
      return phone;
    },
  });
}

export async function getOnDutySecurity() {
  const { data, error } = await supabase.rpc('get_on_duty_security');
  if (error) throw error;
  return data;
}
