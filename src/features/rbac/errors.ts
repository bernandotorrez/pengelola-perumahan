import { AppError } from '@/lib/errors';

/** Backend error keys (the RPCs raise them as the error message) that have a message under `rbac.*`. */
const RBAC_KEYS = new Set([
  'rbac.invalid_name',
  'rbac.invalid_description',
  'rbac.invalid_base_roles',
  'rbac.super_admin_not_allowed',
  'rbac.name_taken',
  'rbac.too_many_roles',
  'rbac.rt_required_for_holders',
  'rbac.user_not_found',
  'rbac.rt_required',
  'rbac.invalid_rt',
  'rbac.rt_not_allowed',
  'rbac.protected_role',
  'rbac.invalid_path',
  'rbac.protected_path',
  'rbac.too_many_denies',
  'rbac.managed_by_estate_role',
]);

/** Keys owned by other namespaces, re-homed under `rbac.*` so one block holds every message this screen can show. */
const FOREIGN_KEYS: Record<string, string> = {
  'common.forbidden': 'rbac.forbidden',
  'common.not_found': 'rbac.not_found',
  'common.invalid_input': 'rbac.invalid_input',
  'auth.mfa_required': 'rbac.mfa_required',
};

/**
 * Turns a PostgREST error (message = backend key, e.g. `rbac.name_taken` even on SQLSTATE 23505)
 * into an AppError whose `messageKey` is always a translatable i18n key.
 */
export function toRbacError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof TypeError) return new AppError('NETWORK_ERROR', 'errors.network', error);
  if (typeof error === 'object' && error !== null) {
    const { code, message } = error as { code?: unknown; message?: unknown };
    const text = typeof message === 'string' ? message.trim() : '';
    const sqlState = typeof code === 'string' ? code : 'UNKNOWN';
    if (RBAC_KEYS.has(text)) return new AppError(sqlState, text, error);
    const foreign = FOREIGN_KEYS[text];
    if (foreign) return new AppError(sqlState, foreign, error);
    if (sqlState === '42501') return new AppError(sqlState, 'rbac.forbidden', error);
    if (/failed to fetch|network/i.test(text)) {
      return new AppError('NETWORK_ERROR', 'errors.network', error);
    }
  }
  return new AppError('UNKNOWN', 'errors.unknown', error);
}
