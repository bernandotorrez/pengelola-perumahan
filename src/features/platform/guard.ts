import type { AuthState } from '@/features/auth/types';

type GuardAuth = Pick<AuthState, 'session' | 'claims' | 'nextAal'>;

/**
 * Route guard of the platform console. The account has no estate, so none of the estate checks in resolveGuard
 * apply: it must be signed in, be a platform admin (is_platform_admin) and hold an aal2 session.
 */
export function resolvePlatformGuard(
  auth: GuardAuth,
  isPlatformAdmin: boolean,
  pathname: string,
): { redirect: string } | null {
  if (!auth.session) return { redirect: `/masuk?redirect=${encodeURIComponent(pathname)}` };
  if (!isPlatformAdmin) return { redirect: '/403' };
  if (auth.claims?.aal === 'aal2') return null;

  const encoded = encodeURIComponent(pathname);
  return auth.nextAal === 'aal2'
    ? { redirect: `/mfa-verifikasi?redirect=${encoded}` }
    : { redirect: `/platform/mfa?redirect=${encoded}` };
}

/** Guard of the enrolment page: same identity checks, but an existing factor means "verify", aal2 means "done". */
export function resolvePlatformMfaGuard(
  auth: GuardAuth,
  isPlatformAdmin: boolean,
  redirectTo: string,
): { redirect: string } | null {
  if (!auth.session) return { redirect: `/masuk?redirect=${encodeURIComponent('/platform/mfa')}` };
  if (!isPlatformAdmin) return { redirect: '/403' };
  if (auth.claims?.aal === 'aal2') return { redirect: redirectTo };
  if (auth.nextAal === 'aal2') {
    return { redirect: `/mfa-verifikasi?redirect=${encodeURIComponent(redirectTo)}` };
  }
  return null;
}

/** Only console paths are valid return targets, so `?redirect=` cannot bounce a platform admin elsewhere. */
export function platformRedirectTarget(raw: string | undefined): string {
  if (!raw || raw.startsWith('//')) return '/platform';
  return raw === '/platform' || raw.startsWith('/platform/') ? raw : '/platform';
}
