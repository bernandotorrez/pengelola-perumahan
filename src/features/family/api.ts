import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type ResidentRow = Database['public']['Tables']['residents']['Row'];
export type HouseholdRow = Database['public']['Tables']['households']['Row'];

export interface FamilyBundle {
  household: HouseholdRow & { unit_label: string; rt_number: number };
  residents: ResidentRow[];
}

export async function getMyFamilyBundle(householdId: string): Promise<FamilyBundle | null> {
  const { data: hh, error } = await supabase
    .from('households')
    .select('*, units(label), rts(number)')
    .eq('id', householdId)
    .maybeSingle();

  if (error) throw error;
  if (!hh) return null;

  const { data: residents, error: resErr } = await supabase
    .from('residents')
    .select('*')
    .eq('household_id', householdId)
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: true });

  if (resErr) throw resErr;

  const unitRel = hh.units as { label?: string } | null;
  const rtRel = hh.rts as { number?: number } | null;

  return {
    household: {
      ...hh,
      unit_label: unitRel?.label ?? '-',
      rt_number: rtRel?.number ?? 0,
    },
    residents: residents ?? [],
  };
}

export async function upsertHouseholdMember(
  householdId: string,
  payload: Record<string, unknown>,
): Promise<string> {
  const { data, error } = await supabase.rpc('upsert_resident', {
    p_household_id: householdId,
    p_resident: payload as unknown as Database['public']['Functions']['upsert_resident']['Args']['p_resident'],
  });
  if (error) throw error;
  return data;
}

export async function updateVotingDelegate(
  householdId: string,
  delegateResidentId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('update_household', {
    p_household_id: householdId,
    p_patch: { voting_delegate_resident_id: delegateResidentId },
  });
  if (error) throw error;
}

export async function deactivateHouseholdMember(
  residentId: string,
  leftAt?: string,
  reason?: string,
): Promise<void> {
  const { error } = await supabase.rpc('deactivate_resident', {
    p_resident_id: residentId,
    p_left_at: leftAt,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function createHouseholdMemberInvite(residentId: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_household_invite', {
    p_resident_id: residentId,
  });
  if (error) throw error;
  return data;
}

export async function acceptHouseholdMemberInvite(token: string): Promise<void> {
  const { error } = await supabase.rpc('accept_household_invite', {
    p_token: token,
  });
  if (error) throw error;
}
