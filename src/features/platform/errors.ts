import { FunctionsHttpError } from '@supabase/supabase-js';

/** Codes the platform RPCs and the platform-invite-admin function can return, mapped to i18n keys under `platform.errors`. */
const MESSAGE_KEYS: Record<string, string> = {
  'common.forbidden': 'forbidden',
  'errors.forbidden': 'forbidden',
  'auth.mfa_required': 'mfa_required',
  'common.not_found': 'not_found',
  'common.invalid_input': 'invalid_input',
  'platform.invalid_slug': 'invalid_slug',
  'platform.slug_reserved': 'slug_reserved',
  'platform.slug_taken': 'slug_taken',
  'platform.invalid_estate': 'invalid_estate',
  'platform.plan_below_units': 'plan_below_units',
  'platform.estate_has_admin': 'estate_has_admin',
  'platform.email_exists': 'email_exists',
  'platform.user_in_other_estate': 'email_exists',
  'platform.admin_cannot_be_estate_admin': 'admin_cannot_be_estate_admin',
  'platform.invalid_invite': 'invalid_invite',
  'platform.invite_failed': 'invite_failed',
  'platform.network': 'network',
};

export class PlatformError extends Error {
  readonly code: string;

  constructor(code: string, cause?: unknown) {
    super(code, { cause });
    this.name = 'PlatformError';
    this.code = code;
  }
}

/** i18n key for a platform error code; unknown codes fall back to the generic message. */
export function platformErrorKey(code: string): string {
  return `platform.errors.${MESSAGE_KEYS[code] ?? 'unknown'}`;
}

/** Normalises a PostgREST error (message = error code), a thrown network error, or an existing PlatformError. */
export function toPlatformError(error: unknown): PlatformError {
  if (error instanceof PlatformError) return error;
  if (error instanceof TypeError) return new PlatformError('platform.network', error);
  if (typeof error === 'object' && error !== null) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    const text = typeof message === 'string' ? message.trim() : '';
    if (code === '42501') {
      return new PlatformError(
        text === 'auth.mfa_required' ? 'auth.mfa_required' : 'common.forbidden',
        error,
      );
    }
    if (text in MESSAGE_KEYS) return new PlatformError(text, error);
    if (/failed to fetch|network/i.test(text)) return new PlatformError('platform.network', error);
  }
  return new PlatformError('unknown', error);
}

/** Reads `{ error: "<code>" }` from a failed Edge Function call. */
export async function toFunctionError(error: unknown): Promise<PlatformError> {
  if (error instanceof FunctionsHttpError) {
    const body: unknown = await error.context.json().catch(() => null);
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
    ) {
      return new PlatformError(body.error, error);
    }
    return new PlatformError('platform.invite_failed', error);
  }
  return toPlatformError(error);
}
