import { describe, expect, it } from 'vitest';
import { mapGrantError, parseInviteAdminBody } from './platform.ts';

const estate = '5f1c2b3a-0000-4000-8000-000000000001';

describe('parseInviteAdminBody', () => {
  it('accepts a valid body and normalises email and name', () => {
    expect(
      parseInviteAdminBody({ estate_id: estate, email: '  Ketua@Example.COM ', full_name: '  Pak Ketua ' }),
    ).toEqual({ estateId: estate, email: 'ketua@example.com', fullName: 'Pak Ketua' });
  });

  it('rejects non-objects, bad ids, bad emails and bad names', () => {
    const base = { estate_id: estate, email: 'a@b.co', full_name: 'Ani' };
    for (const body of [
      null,
      'x',
      [],
      { ...base, estate_id: 'not-a-uuid' },
      { ...base, estate_id: 12 },
      { ...base, email: 'no-at-sign' },
      { ...base, email: `${'a'.repeat(250)}@b.co` },
      { ...base, full_name: 'A' },
      { ...base, full_name: 'x'.repeat(121) },
      { estate_id: estate, email: 'a@b.co' },
    ]) {
      expect(parseInviteAdminBody(body)).toBeNull();
    }
  });
});

describe('mapGrantError', () => {
  it('maps permission and MFA errors to 403', () => {
    expect(mapGrantError({ code: '42501', message: 'common.forbidden' })).toEqual({
      status: 403,
      error: 'errors.forbidden',
    });
    expect(mapGrantError({ code: '42501', message: 'auth.mfa_required' })).toEqual({
      status: 403,
      error: 'auth.mfa_required',
    });
  });

  it('maps business errors to their own keys', () => {
    expect(mapGrantError({ code: '23505', message: 'platform.estate_has_admin' }).status).toBe(409);
    expect(mapGrantError({ code: '23505', message: 'platform.user_in_other_estate' }).error).toBe(
      'platform.email_exists',
    );
    expect(mapGrantError({ code: 'P0001', message: 'common.not_found' }).status).toBe(404);
  });

  it('falls back to a generic failure', () => {
    expect(mapGrantError({ code: 'XX000', message: 'boom' })).toEqual({
      status: 500,
      error: 'platform.invite_failed',
    });
  });
});
