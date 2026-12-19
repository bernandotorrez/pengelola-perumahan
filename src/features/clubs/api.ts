import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type ClubRow = Database['public']['Functions']['list_clubs']['Returns'][number];
export type ClubMemberRow = Database['public']['Functions']['list_club_members']['Returns'][number];

export interface ClubInput {
  name: string;
  sport: string;
  description: string;
}

const clean = (input: ClubInput) => ({
  name: input.name.trim(),
  sport: input.sport.trim() || null,
  description: input.description.trim() || null,
});

/** Clubs of the estate with their member count, whether I joined, and the next scheduled activity. */
export async function listClubs(): Promise<ClubRow[]> {
  const { data, error } = await supabase.rpc('list_clubs');
  if (error) throw error;
  return data ?? [];
}

export async function joinClub(clubId: string): Promise<void> {
  const { error } = await supabase.rpc('join_club', { p_club_id: clubId });
  if (error) throw error;
}

export async function leaveClub(clubId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_club', { p_club_id: clubId });
  if (error) throw error;
}

export async function createClub(estateId: string, input: ClubInput): Promise<void> {
  const { error } = await supabase.from('clubs').insert({ estate_id: estateId, ...clean(input) });
  if (error) throw error;
}

export async function updateClub(clubId: string, input: ClubInput): Promise<void> {
  const { error } = await supabase.from('clubs').update(clean(input)).eq('id', clubId);
  if (error) throw error;
}

export async function setClubActive(clubId: string, isActive: boolean): Promise<void> {
  const { error } = await supabase.from('clubs').update({ is_active: isActive }).eq('id', clubId);
  if (error) throw error;
}

export async function listClubMembers(clubId: string): Promise<ClubMemberRow[]> {
  const { data, error } = await supabase.rpc('list_club_members', { p_club_id: clubId });
  if (error) throw error;
  return data ?? [];
}

export async function removeClubMember(clubId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_club_member', { p_club_id: clubId, p_user_id: userId });
  if (error) throw error;
}
