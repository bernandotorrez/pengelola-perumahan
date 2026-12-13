import type { QueryClient } from '@tanstack/react-query';
import type { PageDeny } from '@/components/layout/navigation';
import type { Database, Json } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { toRbacError } from './errors';

export type AppRoleValue = Database['public']['Enums']['app_role'];

/** The six system roles a custom role may bundle (`super_admin` can never be in a bundle, D43). */
export const BUNDLE_ROLES = [
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
  'security',
] as const satisfies readonly AppRoleValue[];
export type BundleRole = (typeof BUNDLE_ROLES)[number];

export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const DESCRIPTION_MAX = 300;
export const MAX_CUSTOM_ROLES = 30;
export const MAX_PAGE_DENIES = 400;

export interface RoleHolder {
  userId: string;
  fullName: string;
  rtId: string | null;
  rtNumber: number | null;
}

export interface EstateRole {
  id: string;
  name: string;
  description: string;
  baseRoles: BundleRole[];
  holderCount: number;
  holders: RoleHolder[];
  createdAt: string;
  updatedAt: string;
}

export interface EstateRoleInput {
  name: string;
  description: string;
  baseRoles: BundleRole[];
}

/** Cache keys carry the estate id so an account switch in the same tab never shows another estate's data. */
export const estateRolesKey = (estateId: string) => ['rbac', 'roles', estateId] as const;
export const pageAccessKey = (estateId: string) => ['rbac', 'overrides', estateId] as const;
/** Queries of the existing staff assignment screen that custom role changes can make stale. */
export const staffRolesKey = ['staff-roles'] as const;

const isBundleRole = (value: unknown): value is BundleRole =>
  BUNDLE_ROLES.some((role) => role === value);

function parseHolders(value: Json): RoleHolder[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): RoleHolder[] => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return [];
    const { user_id, full_name, rt_id, rt_number } = entry;
    if (typeof user_id !== 'string') return [];
    return [
      {
        userId: user_id,
        fullName: typeof full_name === 'string' ? full_name : '',
        rtId: typeof rt_id === 'string' ? rt_id : null,
        rtNumber: typeof rt_number === 'number' ? rt_number : null,
      },
    ];
  });
}

export async function listEstateRoles(): Promise<EstateRole[]> {
  const { data, error } = await supabase.rpc('list_estate_roles');
  if (error) throw toRbacError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    baseRoles: row.base_roles.filter(isBundleRole),
    holderCount: Number(row.holder_count),
    holders: parseHolders(row.holders),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function createEstateRole(input: EstateRoleInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_estate_role', {
    p_name: input.name.trim(),
    p_description: input.description.trim(),
    p_base_roles: input.baseRoles,
  });
  if (error) throw toRbacError(error);
  return data;
}

export async function updateEstateRole(id: string, input: EstateRoleInput): Promise<void> {
  const { error } = await supabase.rpc('update_estate_role', {
    p_id: id,
    p_name: input.name.trim(),
    p_description: input.description.trim(),
    p_base_roles: input.baseRoles,
  });
  if (error) throw toRbacError(error);
}

export async function deleteEstateRole(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_estate_role', { p_id: id });
  if (error) throw toRbacError(error);
}

export async function assignEstateRole(input: {
  userId: string;
  roleId: string;
  rtId?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('assign_estate_role', {
    p_user_id: input.userId,
    p_estate_role_id: input.roleId,
    p_rt_id: input.rtId || undefined,
  });
  if (error) throw toRbacError(error);
}

export async function revokeEstateRole(input: { userId: string; roleId: string }): Promise<void> {
  const { error } = await supabase.rpc('revoke_estate_role', {
    p_user_id: input.userId,
    p_estate_role_id: input.roleId,
  });
  if (error) throw toRbacError(error);
}

export async function fetchPageAccessOverrides(): Promise<PageDeny[]> {
  const { data, error } = await supabase.rpc('get_page_access_overrides');
  if (error) throw toRbacError(error);
  return (data ?? []).map(({ role, path }) => ({ role, path }));
}

/** `allowed = false` hides the page from the role, `true` removes that hide (never adds a right). */
export async function setPageAccess(input: {
  role: AppRoleValue;
  path: string;
  allowed: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc('set_page_access', {
    p_role: input.role,
    p_path: input.path,
    p_allowed: input.allowed,
  });
  if (error) throw toRbacError(error);
}

/** Removes every hide (or only one role's); resolves to how many were removed. */
export async function resetPageAccess(role?: AppRoleValue): Promise<number> {
  const { data, error } = await supabase.rpc('reset_page_access', role ? { p_role: role } : {});
  if (error) throw toRbacError(error);
  return data;
}

/** How long cached page denies count as fresh for the guard and the menu. */
export const OVERRIDES_STALE_MS = 60_000;

/**
 * Loads the estate's page denies for the route guard. Fails open: a fetch error returns the last
 * known denies (or none), so a flaky request can never lock an admin out of the defaults.
 */
export async function loadPageDenies(client: QueryClient, estateId: string): Promise<PageDeny[]> {
  const key = pageAccessKey(estateId);
  const cached = client.getQueryState<PageDeny[]>(key);
  if (cached?.data && Date.now() - cached.dataUpdatedAt < OVERRIDES_STALE_MS) return cached.data;
  try {
    const denies = await fetchPageAccessOverrides();
    client.setQueryData(key, denies);
    return denies;
  } catch {
    return cached?.data ?? [];
  }
}
