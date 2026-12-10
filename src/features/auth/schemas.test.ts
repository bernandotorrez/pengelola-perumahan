import { describe, expect, it } from 'vitest';
import { signUpSchema } from './schemas';

describe('signUpSchema', () => {
  it('fails with auth.consent_required when consent is false', () => {
    const res = signUpSchema.safeParse({
      full_name: 'Bu Sari',
      email: 'sari@kir2.test',
      password: 'Password123!',
      consent: false,
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.some((i) => i.message === 'auth.consent_required')).toBe(true);
    }
  });

  it('rejects password shorter than 8 characters', () => {
    const res = signUpSchema.safeParse({
      full_name: 'Bu Sari',
      email: 'sari@kir2.test',
      password: '1234567',
      consent: true,
    });
    expect(res.success).toBe(false);
  });
});
