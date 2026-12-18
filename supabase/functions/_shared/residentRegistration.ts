// Pure helpers for the resident registration Edge Functions (register-resident, resident-activate; T1.33, D63).
// No Deno globals here so Vitest can exercise them.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^62[0-9]{8,13}$/;
/** 32 random bytes in base64url without padding. */
export const ACTIVATION_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const OCCUPANCIES = ['owner', 'tenant', 'owner_family', 'other'] as const;
export type Occupancy = (typeof OCCUPANCIES)[number];
export const MIN_PASSWORD_LENGTH = 8;

export type RegisterBody = {
  unitId: string;
  email: string;
  fullName: string;
  phone: string;
  occupancy: Occupancy;
};

function record(body: unknown): Record<string, unknown> | null {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

export function parseRegisterBody(body: unknown): RegisterBody | null {
  const value = record(body);
  if (!value) return null;
  const { unit_id: unitId, email, full_name: fullName, phone, occupancy } = value;
  if (typeof unitId !== 'string' || !UUID.test(unitId)) return null;
  if (typeof email !== 'string' || typeof fullName !== 'string' || typeof phone !== 'string') return null;
  if (typeof occupancy !== 'string' || !(OCCUPANCIES as readonly string[]).includes(occupancy)) return null;
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim();
  if (cleanEmail.length > 254 || !EMAIL.test(cleanEmail)) return null;
  if (cleanName.length < 2 || cleanName.length > 120) return null;
  if (!PHONE.test(phone)) return null;
  return {
    unitId: unitId.toLowerCase(),
    email: cleanEmail,
    fullName: cleanName,
    phone,
    occupancy: occupancy as Occupancy,
  };
}

export type ActivateBody =
  | { action: 'check'; token: string }
  | { action: 'activate'; token: string; password: string; consentVersion: string };

export function parseActivateBody(body: unknown): ActivateBody | null {
  const value = record(body);
  if (!value) return null;
  const { action, token, password, consent_version: consentVersion } = value;
  if (typeof token !== 'string' || !ACTIVATION_TOKEN.test(token)) return null;
  if (action === 'check') return { action, token };
  if (action !== 'activate') return null;
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || password.length > 72) return null;
  if (typeof consentVersion !== 'string' || consentVersion.length < 1 || consentVersion.length > 40) return null;
  return { action, token, password, consentVersion };
}

export type HttpFailure = { status: number; error: string };

/** Maps an error from the registration RPCs to an HTTP failure; unknown errors never leak their message. */
export function mapRegistrationError(error: { code?: string; message?: string }): HttpFailure {
  if (error.code === '42501') {
    return error.message === 'auth.mfa_required'
      ? { status: 403, error: 'auth.mfa_required' }
      : { status: 403, error: 'errors.forbidden' };
  }
  switch (error.message) {
    case 'resident.email_exists':
    case 'resident.registration_pending':
    case 'resident.unit_has_household':
    case 'resident.already_active':
      return { status: 409, error: error.message };
    case 'resident.invalid_registration':
      return { status: 400, error: 'resident.invalid_registration' };
    case 'common.not_found':
      return { status: 404, error: 'common.not_found' };
    case 'resident.registration_expired':
      return { status: 410, error: 'resident.registration_expired' };
    default:
      return { status: 500, error: 'resident.register_failed' };
  }
}

/** Hex SHA-256 of the token, the only form in which a token is ever stored. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Random password for the placeholder account; nobody ever learns it and the activation replaces it. */
export function throwawayPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** First hop of x-forwarded-for / cf-connecting-ip, or null. */
export function clientIp(headers: { get(name: string): string | null }): string | null {
  const forwarded = headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first ? first.slice(0, 64) : null;
}
