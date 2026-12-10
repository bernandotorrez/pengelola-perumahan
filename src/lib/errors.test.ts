import { describe, expect, it } from 'vitest';
import { AppError, toAppError } from './errors';

describe('toAppError', () => {
  it('maps Postgres 42501 to errors.forbidden', () => {
    const err = toAppError({ code: '42501', message: 'permission denied' });
    expect(err).toBeInstanceOf(AppError);
    expect(err.messageKey).toBe('errors.forbidden');
  });

  it('maps Postgres 23505 to errors.duplicate', () => {
    expect(toAppError({ code: '23505', message: 'unique violation' }).messageKey).toBe(
      'errors.duplicate',
    );
  });

  it('preserves P0001 message as i18n key', () => {
    expect(toAppError({ code: 'P0001', message: 'billing.payment_not_pending' }).messageKey).toBe(
      'billing.payment_not_pending',
    );
  });

  it('maps network TypeError to errors.network', () => {
    expect(toAppError(new TypeError('Failed to fetch')).messageKey).toBe('errors.network');
  });

  it('falls back to errors.unknown for unrecognized values', () => {
    expect(toAppError('weird').messageKey).toBe('errors.unknown');
  });
});
