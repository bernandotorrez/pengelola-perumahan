import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type HouseholdOccupancy = Database['public']['Enums']['household_occupancy'];
export type Relationship = Database['public']['Enums']['relationship'];
export type Gender = Database['public']['Enums']['gender'];
export type ResidencyStatus = Database['public']['Enums']['residency_status'];

export interface OnboardingMemberInput {
  full_name: string;
  relationship: Relationship;
  gender: Gender | '';
  birth_date: string;
  phone: string;
  occupation: string;
  residency_status: ResidencyStatus;
  nik: string;
}

export interface SubmittedHouseholdRecord {
  id: string;
  unit_id: string;
  status: Database['public']['Enums']['household_status'];
  occupancy: HouseholdOccupancy;
  move_in_date: string | null;
  rejection_reason: string | null;
  residents: Array<{
    id: string;
    full_name: string;
    relationship: Relationship;
    gender: Gender | null;
    birth_date: string | null;
    phone: string | null;
    occupation: string | null;
    residency_status: ResidencyStatus;
  }>;
}

export async function getMySubmittedHousehold(
  userId: string,
): Promise<SubmittedHouseholdRecord | null> {
  const { data: hh, error } = await supabase
    .from('households')
    .select('id, unit_id, status, occupancy, move_in_date, rejection_reason')
    .eq('submitted_by', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!hh) return null;

  const { data: residents, error: resErr } = await supabase
    .from('residents')
    .select('id, full_name, relationship, gender, birth_date, phone, occupation, residency_status')
    .eq('household_id', hh.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (resErr) throw resErr;

  return {
    ...hh,
    residents: residents ?? [],
  };
}

export async function submitHousehold(input: {
  unitId: string;
  occupancy: HouseholdOccupancy;
  moveInDate: string;
  kkNumber?: string;
  members: OnboardingMemberInput[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('submit_household', {
    p_unit_id: input.unitId,
    p_occupancy: input.occupancy,
    p_move_in_date: input.moveInDate,
    p_members: input.members as unknown as Database['public']['Functions']['submit_household']['Args']['p_members'],
    p_kk_number: input.kkNumber?.trim() ? input.kkNumber.trim() : undefined,
  });
  if (error) throw error;
  return data;
}

export async function resubmitHousehold(input: {
  householdId: string;
  occupancy: HouseholdOccupancy;
  moveInDate: string;
  kkNumber?: string;
  members: OnboardingMemberInput[];
}): Promise<void> {
  const { error } = await supabase.rpc('resubmit_household', {
    p_household_id: input.householdId,
    p_occupancy: input.occupancy,
    p_move_in_date: input.moveInDate,
    p_members: input.members as unknown as Database['public']['Functions']['resubmit_household']['Args']['p_members'],
    p_kk_number: input.kkNumber?.trim() ? input.kkNumber.trim() : undefined,
  });
  if (error) throw error;
}
