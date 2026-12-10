import type { AppClaims, AppRole } from '@/features/auth/types';

export type { AppClaims, AppRole };

const BOARD_ROLES: readonly AppRole[] = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
];

const EMPTY_CLAIMS: AppClaims = {
  estate_id: null,
  roles: [],
  rt_scopes: [],
  household_id: null,
  household_move_in: null,
  occupied_unit_ids: [],
  owned_unit_ids: [],
  is_household_head: false,
  claims_version: 0,
  aal: 'aal1',
};

function decodeBase64Url(segment: string): string {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(padded);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf8');
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

export function decodeClaims(accessToken: string | null | undefined): AppClaims {
  if (!accessToken) {
    return { ...EMPTY_CLAIMS };
  }

  const parts = accessToken.split('.');
  const payloadSegment = parts[1];
  if (!payloadSegment) {
    return { ...EMPTY_CLAIMS };
  }

  try {
    const raw = JSON.parse(decodeBase64Url(payloadSegment)) as Record<string, unknown>;
    return {
      estate_id: typeof raw.estate_id === 'string' && raw.estate_id.length > 0 ? raw.estate_id : null,
      roles: asStringArray(raw.roles) as AppRole[],
      rt_scopes: asStringArray(raw.rt_scopes),
      household_id:
        typeof raw.household_id === 'string' && raw.household_id.length > 0 ? raw.household_id : null,
      household_move_in:
        typeof raw.household_move_in === 'string' && raw.household_move_in.length > 0
          ? raw.household_move_in
          : null,
      occupied_unit_ids: asStringArray(raw.occupied_unit_ids),
      owned_unit_ids: asStringArray(raw.owned_unit_ids),
      is_household_head: raw.is_household_head === true,
      claims_version: typeof raw.claims_version === 'number' ? raw.claims_version : 0,
      aal: raw.aal === 'aal2' ? 'aal2' : 'aal1',
    };
  } catch {
    return { ...EMPTY_CLAIMS };
  }
}

export function hasRole(claims: AppClaims | null | undefined, role: AppRole): boolean {
  if (!claims) return false;
  return claims.roles.includes(role);
}

export function hasAnyRole(claims: AppClaims | null | undefined, roles: readonly AppRole[]): boolean {
  if (!claims) return false;
  return roles.some((r) => claims.roles.includes(r));
}

export function isBoard(claims: AppClaims | null | undefined): boolean {
  return hasAnyRole(claims, BOARD_ROLES);
}
