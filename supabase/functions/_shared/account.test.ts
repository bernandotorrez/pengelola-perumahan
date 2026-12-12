import { describe, expect, it } from 'vitest';
import {
  bearerToken,
  decodeJwtPayload,
  deletedAccountEmail,
  exportFileName,
  mapAnonymizeError,
  needsMfaStepUp,
  parsePasswordBody,
} from './account.ts';

function jwt(payload: object) {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${encode({ alg: 'HS256' })}.${encode(payload)}.signature`;
}

describe('account helpers', () => {
  it('decodes the JWT payload and rejects malformed tokens', () => {
    expect(decodeJwtPayload(jwt({ aal: 'aal2', sub: 'u-1' }))).toEqual({ aal: 'aal2', sub: 'u-1' });
    expect(decodeJwtPayload('not-a-jwt')).toBeNull();
    expect(decodeJwtPayload('a.%%%.c')).toBeNull();
  });

  it('extracts bearer tokens', () => {
    expect(bearerToken('Bearer abc.def.ghi')).toBe('abc.def.ghi');
    expect(bearerToken('bearer  x')).toBe('x');
    expect(bearerToken('Basic abc')).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it('requires aal2 only for users who enrolled MFA', () => {
    expect(needsMfaStepUp('aal1', 1)).toBe(true);
    expect(needsMfaStepUp(undefined, 1)).toBe(true);
    expect(needsMfaStepUp('aal2', 1)).toBe(false);
    expect(needsMfaStepUp('aal1', 0)).toBe(false);
  });

  it('builds the unusable replacement email and the export file name', () => {
    expect(deletedAccountEmail('abc')).toBe('deleted+abc@invalid.local');
    expect(exportFileName(new Date('2026-12-12T20:00:00Z'))).toBe('data-saya-satupagar-2026-12-12.json');
  });

  it('validates the password body', () => {
    expect(parsePasswordBody({ password: 'secret' })).toBe('secret');
    expect(parsePasswordBody({ password: '' })).toBeNull();
    expect(parsePasswordBody({ password: 5 })).toBeNull();
    expect(parsePasswordBody(null)).toBeNull();
    expect(parsePasswordBody([])).toBeNull();
  });

  it('maps anonymisation errors', () => {
    expect(mapAnonymizeError({ message: 'roles.last_super_admin' })).toEqual({
      status: 409,
      error: 'roles.last_super_admin',
    });
    expect(mapAnonymizeError({ message: 'boom' }).status).toBe(500);
  });
});
