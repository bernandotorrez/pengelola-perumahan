import { supabase } from '@/lib/supabase';
import { PlatformError, toFunctionError, toPlatformError } from './errors';

// The platform console talks to exactly these RPCs and one Edge Function. It never queries a domain table
// (D41, docs/05 §3.4): a platform admin has no estate in the JWT, so RLS would return nothing anyway.

export interface PlatformEstate {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  unitsCount: number;
  activeHouseholdsCount: number;
  /** Homes the plan allows; null = no limit. */
  maxHomes: number | null;
}

export interface CreatedEstate {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  timezone: string;
  isActive: boolean;
}

export const platformEstatesKey = ['platform', 'estates'] as const;

export async function listPlatformEstates(): Promise<PlatformEstate[]> {
  const { data, error } = await supabase.rpc('platform_list_estates');
  if (error) throw toPlatformError(error);
  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: row.city || null,
    timezone: row.timezone,
    isActive: row.is_active,
    createdAt: row.created_at,
    unitsCount: Number(row.units_count),
    activeHouseholdsCount: Number(row.active_households_count),
    maxHomes: row.max_homes ?? null,
  }));
}

export interface CreateEstateInput {
  slug: string;
  name: string;
  city: string;
  timezone: string;
}

function parseCreated(value: unknown): CreatedEstate {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PlatformError('unknown');
  }
  const row = value as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.slug !== 'string' || typeof row.name !== 'string') {
    throw new PlatformError('unknown');
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    city: typeof row.city === 'string' && row.city.length > 0 ? row.city : null,
    timezone: typeof row.timezone === 'string' ? row.timezone : 'Asia/Jakarta',
    isActive: row.is_active !== false,
  };
}

export async function createPlatformEstate(input: CreateEstateInput): Promise<CreatedEstate> {
  const { data, error } = await supabase.rpc('platform_create_estate', {
    p_slug: input.slug.trim(),
    p_name: input.name.trim(),
    p_city: input.city.trim() || undefined,
    p_timezone: input.timezone,
  });
  if (error) throw toPlatformError(error);
  return parseCreated(data);
}

export async function setPlatformEstateActive(estateId: string, active: boolean): Promise<void> {
  const { error } = await supabase.rpc('platform_set_estate_active', {
    p_estate_id: estateId,
    p_active: active,
  });
  if (error) throw toPlatformError(error);
}

export async function setPlatformEstatePlan(
  estateId: string,
  maxHomes: number | null,
): Promise<void> {
  const { error } = await supabase.rpc('platform_set_estate_plan', {
    p_estate_id: estateId,
    // null means "no limit"; the generated type cannot express a nullable argument.
    p_max_homes: maxHomes as number,
  });
  if (error) throw toPlatformError(error);
}

export interface InviteFirstAdminInput {
  estateId: string;
  email: string;
  fullName: string;
}

export interface InviteFirstAdminResult {
  userId: string;
  /** False when the account already existed and was simply appointed (no email was sent). */
  invited: boolean;
}

export async function inviteFirstAdmin(
  input: InviteFirstAdminInput,
): Promise<InviteFirstAdminResult> {
  const { data, error } = await supabase.functions.invoke('platform-invite-admin', {
    body: {
      estate_id: input.estateId,
      email: input.email.trim(),
      full_name: input.fullName.trim(),
    },
  });
  if (error) throw await toFunctionError(error);
  const body: unknown = data;
  if (
    typeof body !== 'object' ||
    body === null ||
    !('user_id' in body) ||
    typeof body.user_id !== 'string'
  ) {
    throw new PlatformError('platform.invite_failed');
  }
  return { userId: body.user_id, invited: !('invited' in body) || body.invited !== false };
}
