import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { refreshAuthSession } from '../session';

export interface EnrollTotpResult {
  factorId: string;
  qrSvg: string;
  secret: string;
}

let enrollInFlight: Promise<EnrollTotpResult> | null = null;

export function enrollTotp(): Promise<EnrollTotpResult> {
  if (enrollInFlight) {
    return enrollInFlight;
  }

  enrollInFlight = (async () => {
    const { data: existing } = await supabase.auth.mfa.listFactors();
    const unverified = (existing?.all ?? []).filter(
      (f) => f.status !== 'verified' && f.factor_type === 'totp',
    );
    for (const factor of unverified) {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }

    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `SatuPagar ${Date.now()}`,
    });

    if (error || !data) {
      throw toAppError(error ?? new Error('Failed to enroll MFA'));
    }

    return {
      factorId: data.id,
      qrSvg: data.totp.qr_code,
      secret: data.totp.secret,
    };
  })().finally(() => {
    enrollInFlight = null;
  });

  return enrollInFlight;
}

export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const trimmed = code.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    throw new AppError('MFA_CODE_INVALID', 'auth.mfa_code_invalid');
  }

  const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({ factorId });
  if (challengeErr || !challenge) {
    throw toAppError(challengeErr ?? new Error('MFA challenge failed'));
  }

  const { error: verifyErr } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.id,
    code: trimmed,
  });

  if (verifyErr) {
    throw new AppError('MFA_VERIFY_FAILED', 'auth.mfa_code_invalid', verifyErr);
  }

  await refreshAuthSession();
}

export async function getAal(): Promise<{ current: 'aal1' | 'aal2'; next: 'aal1' | 'aal2' }> {
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) {
    return { current: 'aal1', next: 'aal1' };
  }
  return {
    current: data.currentLevel === 'aal2' ? 'aal2' : 'aal1',
    next: data.nextLevel === 'aal2' ? 'aal2' : 'aal1',
  };
}

export async function listVerifiedTotpFactors() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) {
    throw toAppError(error);
  }
  return (data?.totp ?? []).filter((f) => f.status === 'verified');
}

export async function unenrollTotpFactor(factorId: string): Promise<void> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) {
    throw toAppError(error);
  }
  await refreshAuthSession();
}
