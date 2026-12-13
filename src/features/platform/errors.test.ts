import { FunctionsHttpError } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { platformErrorKey, toFunctionError, toPlatformError } from './errors';

describe('toPlatformError', () => {
  it('uses the message of a PostgREST error as the code', () => {
    expect(toPlatformError({ code: '23505', message: 'platform.slug_taken' }).code).toBe('platform.slug_taken');
    expect(toPlatformError({ code: '22023', message: 'platform.slug_reserved' }).code).toBe(
      'platform.slug_reserved',
    );
  });

  it('separates a missing second factor from plain forbidden', () => {
    expect(toPlatformError({ code: '42501', message: 'auth.mfa_required' }).code).toBe('auth.mfa_required');
    expect(toPlatformError({ code: '42501', message: 'common.forbidden' }).code).toBe('common.forbidden');
  });

  it('recognises network failures and unknown errors', () => {
    expect(toPlatformError(new TypeError('Failed to fetch')).code).toBe('platform.network');
    expect(toPlatformError({ code: 'XX000', message: 'boom' }).code).toBe('unknown');
  });
});

describe('platformErrorKey', () => {
  it('maps every code to a key under platform.errors, with a generic fallback', () => {
    expect(platformErrorKey('platform.estate_has_admin')).toBe('platform.errors.estate_has_admin');
    expect(platformErrorKey('platform.user_in_other_estate')).toBe('platform.errors.email_exists');
    expect(platformErrorKey('errors.forbidden')).toBe('platform.errors.forbidden');
    expect(platformErrorKey('whatever')).toBe('platform.errors.unknown');
  });
});

describe('toFunctionError', () => {
  it('reads the error code from a failed function response', async () => {
    const response = new Response(JSON.stringify({ error: 'platform.email_exists' }), { status: 409 });
    expect((await toFunctionError(new FunctionsHttpError(response))).code).toBe('platform.email_exists');
  });

  it('falls back to invite_failed when the body has no code', async () => {
    const response = new Response('not json', { status: 500 });
    expect((await toFunctionError(new FunctionsHttpError(response))).code).toBe('platform.invite_failed');
  });
});
