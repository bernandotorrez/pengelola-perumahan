import { describe, expect, it } from 'vitest';
import {
  clientIp,
  mapRegistrationError,
  parseActivateBody,
  parseRegisterBody,
  sha256Hex,
  throwawayPassword,
} from './residentRegistration.ts';

const unit = '5f1c2b3a-0000-4000-8000-000000000001';
const token = 'A'.repeat(43);

describe('parseRegisterBody', () => {
  const base = { unit_id: unit, email: ' Budi@Example.COM ', full_name: ' Budi Santoso ', phone: '6281234567890', occupancy: 'owner' };

  it('accepts a valid body and normalises email and name', () => {
    expect(parseRegisterBody(base)).toEqual({
      unitId: unit,
      email: 'budi@example.com',
      fullName: 'Budi Santoso',
      phone: '6281234567890',
      occupancy: 'owner',
    });
  });

  it('rejects anything else', () => {
    for (const body of [
      null,
      [],
      'x',
      { ...base, unit_id: 'nope' },
      { ...base, email: 'no-at' },
      { ...base, full_name: 'B' },
      { ...base, phone: '081234567890' },
      { ...base, occupancy: 'squatter' },
      { ...base, phone: 6281234567890 },
    ]) {
      expect(parseRegisterBody(body)).toBeNull();
    }
  });
});

describe('parseActivateBody', () => {
  it('accepts check and activate', () => {
    expect(parseActivateBody({ action: 'check', token })).toEqual({ action: 'check', token });
    expect(parseActivateBody({ action: 'activate', token, password: 'rahasia123', consent_version: '2026-12-v1' })).toEqual({
      action: 'activate',
      token,
      password: 'rahasia123',
      consentVersion: '2026-12-v1',
    });
  });

  it('rejects malformed tokens, short passwords, missing consent and unknown actions', () => {
    const ok = { action: 'activate', token, password: 'rahasia123', consent_version: 'v1' };
    for (const body of [
      null,
      { ...ok, token: 'short' },
      { ...ok, token: `${'A'.repeat(42)}!` },
      { ...ok, password: 'pendek' },
      { ...ok, consent_version: '' },
      { ...ok, action: 'delete' },
    ]) {
      expect(parseActivateBody(body)).toBeNull();
    }
  });
});

describe('mapRegistrationError', () => {
  it('maps authorisation, conflicts and unknown errors without leaking messages', () => {
    expect(mapRegistrationError({ code: '42501', message: 'auth.mfa_required' })).toEqual({ status: 403, error: 'auth.mfa_required' });
    expect(mapRegistrationError({ code: '42501', message: 'common.forbidden' })).toEqual({ status: 403, error: 'errors.forbidden' });
    expect(mapRegistrationError({ code: '23505', message: 'resident.email_exists' })).toEqual({ status: 409, error: 'resident.email_exists' });
    expect(mapRegistrationError({ code: 'P0001', message: 'resident.unit_has_household' }).status).toBe(409);
    expect(mapRegistrationError({ code: 'XX000', message: 'relation "private.x" does not exist' })).toEqual({
      status: 500,
      error: 'resident.register_failed',
    });
  });
});

describe('helpers', () => {
  it('hashes tokens with SHA-256 hex', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('creates unpredictable throw-away passwords', () => {
    expect(throwawayPassword()).toMatch(/^[0-9a-f]{64}$/);
    expect(throwawayPassword()).not.toBe(throwawayPassword());
  });

  it('reads the first client IP', () => {
    const headers = new Headers({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' });
    expect(clientIp(headers)).toBe('1.2.3.4');
    expect(clientIp(new Headers())).toBeNull();
  });
});
