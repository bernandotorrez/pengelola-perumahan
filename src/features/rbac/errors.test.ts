import { describe, expect, it } from 'vitest';
import id from '@/locales/id.json';
import { toRbacError } from './errors';

const BACKEND_KEYS = [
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
  'common.forbidden',
  'common.not_found',
  'common.invalid_input',
  'auth.mfa_required',
];

const hasKey = (key: string): boolean =>
  typeof key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], id) === 'string';

describe('toRbacError', () => {
  it('maps every backend error key to a message that exists in id.json', () => {
    for (const key of BACKEND_KEYS) {
      const { messageKey } = toRbacError({ code: 'P0001', message: key });
      expect(hasKey(messageKey), `${key} -> ${messageKey}`).toBe(true);
    }
    for (const fallback of ['errors.network', 'errors.unknown']) expect(hasKey(fallback)).toBe(true);
  });

  it('keeps backend rbac keys even when SQLSTATE would map to a generic message', () => {
    const error = toRbacError({ code: '23505', message: 'rbac.name_taken' });
    expect(error.messageKey).toBe('rbac.name_taken');
  });

  it.each([
    'rbac.invalid_name',
    'rbac.invalid_description',
    'rbac.invalid_base_roles',
    'rbac.super_admin_not_allowed',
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
  ])('passes %s through', (key) => {
    expect(toRbacError({ code: 'P0001', message: key }).messageKey).toBe(key);
  });

  it('re-homes common and auth keys under rbac.*', () => {
    expect(toRbacError({ code: 'P0001', message: 'common.not_found' }).messageKey).toBe(
      'rbac.not_found',
    );
    expect(toRbacError({ code: 'P0001', message: 'common.invalid_input' }).messageKey).toBe(
      'rbac.invalid_input',
    );
    expect(toRbacError({ code: '42501', message: 'auth.mfa_required' }).messageKey).toBe(
      'rbac.mfa_required',
    );
    expect(toRbacError({ code: '42501', message: 'common.forbidden' }).messageKey).toBe(
      'rbac.forbidden',
    );
    expect(toRbacError({ code: '42501', message: 'permission denied' }).messageKey).toBe(
      'rbac.forbidden',
    );
  });

  it('falls back to network and unknown messages', () => {
    expect(toRbacError(new TypeError('Failed to fetch')).messageKey).toBe('errors.network');
    expect(toRbacError({ code: 'XX000', message: 'boom' }).messageKey).toBe('errors.unknown');
    expect(toRbacError('nope').messageKey).toBe('errors.unknown');
  });
});
