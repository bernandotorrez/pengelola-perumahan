import { FunctionsHttpError } from '@supabase/supabase-js';

/** Error codes from the registration RPCs and Edge Functions, mapped to i18n keys under `residentRegistration.errors`. */
const MESSAGE_KEYS: Record<string, string> = {
  'common.forbidden': 'forbidden',
  'errors.forbidden': 'forbidden',
  'auth.mfa_required': 'mfa_required',
  'common.not_found': 'not_found',
  'common.rate_limited': 'rate_limited',
  'resident.email_exists': 'email_exists',
  'resident.registration_pending': 'registration_pending',
  'resident.unit_has_household': 'unit_has_household',
  'resident.already_active': 'already_active',
  'resident.invalid_registration': 'invalid_registration',
  'resident.registration_expired': 'registration_expired',
  'resident.register_failed': 'register_failed',
  'resident.activation_invalid': 'activation_invalid',
  'resident.activate_failed': 'activate_failed',
  'auth.weak_password': 'weak_password',
};

export class ResidentRegistrationError extends Error {
  readonly code: string;

  constructor(code: string, cause?: unknown) {
    super(code, { cause });
    this.name = 'ResidentRegistrationError';
    this.code = code;
  }
}

export function registrationErrorKey(code: string): string {
  return `residentRegistration.errors.${MESSAGE_KEYS[code] ?? 'unknown'}`;
}

/** Normalises a PostgREST error (message = code), a network failure or an existing error. */
export function toRegistrationError(error: unknown): ResidentRegistrationError {
  if (error instanceof ResidentRegistrationError) return error;
  if (error instanceof TypeError) return new ResidentRegistrationError('network', error);
  if (typeof error === 'object' && error !== null) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    const text = typeof message === 'string' ? message.trim() : '';
    if (code === '42501') {
      return new ResidentRegistrationError(text === 'auth.mfa_required' ? 'auth.mfa_required' : 'common.forbidden', error);
    }
    if (text in MESSAGE_KEYS) return new ResidentRegistrationError(text, error);
    if (/failed to fetch|network/i.test(text)) return new ResidentRegistrationError('network', error);
  }
  return new ResidentRegistrationError('unknown', error);
}

/** Reads `{ error: "<code>" }` from a failed Edge Function call. */
export async function toFunctionError(error: unknown): Promise<ResidentRegistrationError> {
  if (error instanceof FunctionsHttpError) {
    const body: unknown = await error.context.json().catch(() => null);
    if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
      return new ResidentRegistrationError(body.error, error);
    }
  }
  return toRegistrationError(error);
}
