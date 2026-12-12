// Pure helpers for the UU PDP functions (export-my-data, delete-my-account).
// No Deno globals here so Vitest can exercise them.

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const json = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    const value: unknown = JSON.parse(json);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(header?.trim() ?? '');
  return match?.[1] ?? null;
}

/** A user who enrolled MFA must present an aal2 session before a destructive action. */
export function needsMfaStepUp(aal: unknown, verifiedFactorCount: number): boolean {
  return verifiedFactorCount > 0 && aal !== 'aal2';
}

export function deletedAccountEmail(userId: string): string {
  return `deleted+${userId}@invalid.local`;
}

export function exportFileName(now: Date): string {
  return `data-saya-satupagar-${now.toISOString().slice(0, 10)}.json`;
}

export function parsePasswordBody(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const password = (body as Record<string, unknown>).password;
  return typeof password === 'string' && password.length > 0 && password.length <= 1024
    ? password
    : null;
}

export type DeleteFailure = { status: number; error: string };

/** Maps an RPC error from anonymize_user_account to an HTTP failure. */
export function mapAnonymizeError(error: { code?: string; message?: string }): DeleteFailure {
  if (error.message === 'roles.last_super_admin') {
    return { status: 409, error: 'roles.last_super_admin' };
  }
  if (error.message === 'common.not_found') return { status: 404, error: 'common.not_found' };
  return { status: 500, error: 'privacy_tools.delete_failed' };
}

export type ExportFailure = { status: number; error: string; retryAfterSeconds?: number };

/**
 * Maps an RPC error from export_my_data to an HTTP failure. The rate-limit error carries the seconds until the
 * next export in its detail field; it is clamped so a bad value can never produce an absurd Retry-After.
 */
export function mapExportError(error: { code?: string; message?: string; details?: string | null }): ExportFailure {
  if (error.code === '42501') return { status: 401, error: 'errors.forbidden' };
  if (error.message === 'privacy_tools.export_rate_limited') {
    const seconds = Number.parseInt(error.details ?? '', 10);
    const retryAfterSeconds = Number.isFinite(seconds) ? Math.min(Math.max(seconds, 1), 3600) : 3600;
    return { status: 429, error: 'privacy_tools.export_rate_limited', retryAfterSeconds };
  }
  if (error.message === 'common.not_found') return { status: 404, error: 'common.not_found' };
  return { status: 500, error: 'privacy_tools.export_failed' };
}
