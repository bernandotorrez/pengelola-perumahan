import { describe, expect, it } from 'vitest';
import { decodeClaims, hasRole, isBoard } from './permissions';

function makeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
}

describe('permissions', () => {
  it('decodes custom claims and aal from JWT', () => {
    const token = makeJwt({
      sub: 'user-1',
      estate_id: 'est-1',
      roles: ['warga', 'ketua_rt'],
      rt_scopes: ['rt-3'],
      occupied_unit_ids: ['unit-c12'],
      aal: 'aal2',
      is_household_head: true,
      claims_version: 2,
    });

    const claims = decodeClaims(token);
    expect(claims.estate_id).toBe('est-1');
    expect(claims.roles).toEqual(['warga', 'ketua_rt']);
    expect(claims.aal).toBe('aal2');
    expect(hasRole(claims, 'ketua_rt')).toBe(true);
    expect(isBoard(claims)).toBe(true);
  });

  it('defaults missing custom claims safely', () => {
    const token = makeJwt({ sub: 'user-2' });
    const claims = decodeClaims(token);
    expect(claims.roles).toEqual([]);
    expect(claims.estate_id).toBeNull();
    expect(claims.aal).toBe('aal1');
    expect(isBoard({ ...claims, roles: ['warga', 'security'] })).toBe(false);
  });
});
