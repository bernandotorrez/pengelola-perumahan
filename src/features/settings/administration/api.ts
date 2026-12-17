import { redirect } from '@tanstack/react-router';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { ensureAuthLoaded } from '@/features/auth/session';
import { AppError } from '@/lib/errors';
import type { Database } from '@/lib/database.types';
import { hasRole } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';

export type StaffRole = Database['public']['Enums']['app_role'];
export const staffRoles: StaffRole[] = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
  'security',
];
export type RoleScope = { role: StaffRole; rtId: string };
export type VotingRight = Database['public']['Enums']['voting_right'];
export type EstateContact = { name: string; address: string; city: string; phone: string };

export async function requireEstateAdmin() {
  const { claims } = await ensureAuthLoaded();
  if (!hasRole(claims, 'super_admin')) throw redirect({ to: '/403' });
}

export async function readEstateContact(estateId: string): Promise<EstateContact> {
  const [estate, settings] = await Promise.all([
    supabase.from('estates').select('name, address, city').eq('id', estateId).single(),
    supabase
      .from('estate_settings')
      .select('security_post_phone')
      .eq('estate_id', estateId)
      .single(),
  ]);
  if (estate.error) throw estate.error;
  if (settings.error) throw settings.error;
  return {
    name: estate.data.name,
    address: estate.data.address ?? '',
    city: estate.data.city ?? '',
    phone: settings.data.security_post_phone ?? '',
  };
}

export async function saveEstateContact(contact: EstateContact) {
  const { error } = await supabase.rpc('update_estate_contact', {
    p_name: contact.name.trim(),
    p_address: contact.address.trim(),
    p_city: contact.city.trim(),
    p_security_post_phone: contact.phone,
  });
  if (error) throw error;
}

export async function readVotingRight(estateId: string): Promise<VotingRight> {
  const { data, error } = await supabase.from('estate_settings')
    .select('voting_right').eq('estate_id', estateId).single();
  if (error) throw error;
  return data.voting_right;
}

export async function saveVotingRight(estateId: string, right: VotingRight): Promise<VotingRight> {
  const { data, error } = await supabase.from('estate_settings')
    .update({ voting_right: right }).eq('estate_id', estateId).select('voting_right').single();
  if (error) throw error;
  return data.voting_right;
}

export async function listEstateProfiles(estateId: string, search: string) {
  const query = supabase
    .from('profiles')
    .select('id, full_name')
    .eq('estate_id', estateId)
    .is('anonymized_at', null)
    .order('full_name')
    .order('id')
    .limit(20);
  const term = search.trim().replace(/[\\%_]/g, (char) => `\\${char}`);
  const { data, error } = await (term ? query.ilike('full_name', `%${term}%`) : query);
  if (error) throw error;
  return data;
}

export async function listRoleScopes(estateId: string) {
  const { data, error } = await supabase
    .from('rts')
    .select('id, number, name')
    .eq('estate_id', estateId)
    .order('number');
  if (error) throw error;
  return data;
}

export async function listStaffRoles(estateId: string, userId: string) {
  const { data, error } = await supabase
    .from('user_roles')
    .select('id, role, rt_id, source_estate_role_id, rts(number, name)')
    .eq('estate_id', estateId)
    .eq('user_id', userId)
    .is('revoked_at', null)
    .order('role');
  if (error) throw error;
  return data;
}

export interface RoleHolder {
  userId: string;
  name: string;
  role: string;
  rt: string | null;
  /** Set when the role comes from a custom role of the estate rather than being granted directly. */
  viaEstateRoleId: string | null;
}

/** Everyone who holds a staff role in the estate, with their names: the "who is Ketua Paguyuban?" view. */
export async function listRoleHolders(estateId: string): Promise<RoleHolder[]> {
  const { data: rows, error } = await supabase
    .from('user_roles')
    .select('user_id, role, source_estate_role_id, rts(number)')
    .eq('estate_id', estateId)
    .is('revoked_at', null)
    .limit(1000);
  if (error) throw error;
  const ids = [...new Set(rows.map((row) => row.user_id))];
  const names = new Map<string, string>();
  if (ids.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name')
      .eq('estate_id', estateId)
      .in('id', ids);
    if (profileError) throw profileError;
    for (const profile of profiles) names.set(profile.id, profile.full_name);
  }
  return rows.map((row) => ({
    userId: row.user_id,
    name: names.get(row.user_id) ?? '',
    role: row.role,
    rt: row.rts ? `RT ${row.rts.number}` : null,
    viaEstateRoleId: row.source_estate_role_id,
  }));
}

export async function updateRole(action: 'grant' | 'revoke', userId: string, scope: RoleScope) {
  const { error } = await supabase.rpc(action === 'grant' ? 'grant_role' : 'revoke_role', {
    p_user_id: userId,
    p_role: scope.role,
    p_rt_id: scope.rtId || undefined,
  });
  if (
    error?.message === 'roles.last_super_admin' ||
    error?.message === 'roles.invalid_scope' ||
    error?.message.startsWith('rbac.')
  ) {
    throw new AppError(error.code, error.message);
  }
  if (error) throw error;
}

export async function inviteStaff(values: {
  email: string;
  name: string;
  phone: string | null;
  scope: RoleScope;
}) {
  const { error } = await supabase.functions.invoke('invite-staff', {
    body: {
      email: values.email,
      full_name: values.name,
      phone: values.phone,
      roles: [{ role: values.scope.role, rt_id: values.scope.rtId || null }],
    },
  });
  if (error instanceof FunctionsHttpError) {
    const body: unknown = await error.context.json().catch(() => null);
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
      throw new AppError('STAFF_INVITE_FAILED', body.error);
    }
  }
  if (error) throw new AppError('STAFF_INVITE_FAILED', 'roles.invite_failed');
}
