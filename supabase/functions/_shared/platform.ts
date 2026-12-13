// Pure helpers for the platform console Edge Function (platform-invite-admin). No Deno globals so Vitest can
// exercise them.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type InviteAdminBody = { estateId: string; email: string; fullName: string };

/** Validates the request body; returns null for anything that is not exactly what the function expects. */
export function parseInviteAdminBody(body: unknown): InviteAdminBody | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { estate_id: estateId, email, full_name: fullName } = body as Record<string, unknown>;
  if (typeof estateId !== 'string' || !UUID.test(estateId)) return null;
  if (typeof email !== 'string' || typeof fullName !== 'string') return null;
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = fullName.trim();
  if (cleanEmail.length > 254 || !EMAIL.test(cleanEmail)) return null;
  if (cleanName.length < 2 || cleanName.length > 120) return null;
  return { estateId: estateId.toLowerCase(), email: cleanEmail, fullName: cleanName };
}

export type HttpFailure = { status: number; error: string };

/** Maps an error from platform_grant_first_admin to an HTTP failure. */
export function mapGrantError(error: { code?: string; message?: string }): HttpFailure {
  if (error.code === '42501') {
    return error.message === 'auth.mfa_required'
      ? { status: 403, error: 'auth.mfa_required' }
      : { status: 403, error: 'errors.forbidden' };
  }
  switch (error.message) {
    case 'platform.estate_has_admin':
      return { status: 409, error: 'platform.estate_has_admin' };
    case 'platform.user_in_other_estate':
      return { status: 409, error: 'platform.email_exists' };
    case 'platform.admin_cannot_be_estate_admin':
      return { status: 409, error: 'platform.admin_cannot_be_estate_admin' };
    case 'common.not_found':
      return { status: 404, error: 'common.not_found' };
    default:
      return { status: 500, error: 'platform.invite_failed' };
  }
}
