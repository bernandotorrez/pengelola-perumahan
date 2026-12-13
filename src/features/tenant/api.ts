import { supabase } from '@/lib/supabase';

export interface EstatePublic {
  slug: string;
  name: string;
  city: string | null;
  isActive: boolean;
}

function parseEstatePublic(value: unknown): EstatePublic | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.slug !== 'string' || typeof row.name !== 'string') return null;
  return {
    slug: row.slug,
    name: row.name,
    city: typeof row.city === 'string' && row.city.length > 0 ? row.city : null,
    isActive: row.is_active !== false,
  };
}

/** Public lookup of an estate by subdomain; null when no estate has that slug. Readable by anon. */
export async function getEstatePublic(slug: string): Promise<EstatePublic | null> {
  const { data, error } = await supabase.rpc('get_estate_public', { p_slug: slug });
  if (error) throw error;
  return parseEstatePublic(data);
}

/** The slug of the signed-in user's own estate, or null (new accounts, platform admins). */
export async function getMyEstateSlug(): Promise<string | null> {
  const { data, error } = await supabase.rpc('get_my_estate_slug');
  if (error) throw error;
  return typeof data === 'string' && data.length > 0 ? data : null;
}

export async function getIsPlatformAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_platform_admin');
  if (error) throw error;
  return data === true;
}
