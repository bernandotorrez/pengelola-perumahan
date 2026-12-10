import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import * as sessionMod from '../session';
import { verifyTotp } from './api';

describe('MFA API', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects non-6-digit codes with auth.mfa_code_invalid without calling API', async () => {
    const challengeSpy = vi.spyOn(supabase.auth.mfa, 'challenge');

    await expect(verifyTotp('factor-1', '12ab')).rejects.toThrowError(AppError);
    await expect(verifyTotp('factor-1', '12ab')).rejects.toMatchObject({
      messageKey: 'auth.mfa_code_invalid',
    });
    expect(challengeSpy).not.toHaveBeenCalled();
  });

  it('challenges, verifies with challengeId, and refreshes auth session', async () => {
    const challengeSpy = vi
      .spyOn(supabase.auth.mfa, 'challenge')
      .mockResolvedValue({ data: { id: 'chal-99', type: 'totp', expires_at: 0 }, error: null });
    const verifySpy = vi
      .spyOn(supabase.auth.mfa, 'verify')
      .mockResolvedValue({ data: {} as never, error: null });
    const refreshSpy = vi
      .spyOn(sessionMod, 'refreshAuthSession')
      .mockResolvedValue({ session: null, claims: null, nextAal: null, isLoading: false });

    await verifyTotp('factor-1', '123456');

    expect(challengeSpy).toHaveBeenCalledWith({ factorId: 'factor-1' });
    expect(verifySpy).toHaveBeenCalledWith({
      factorId: 'factor-1',
      challengeId: 'chal-99',
      code: '123456',
    });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });
});
