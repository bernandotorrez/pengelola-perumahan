import { describe, expect, it } from 'vitest';
import { filterNav, canAccessPath, PLATFORM_NAV } from '@/components/layout/navigation';
import { makeAuthState, makeClaims } from '@/test/factories';
import { platformRedirectTarget, resolvePlatformGuard, resolvePlatformMfaGuard } from './guard';

const platformClaims = (aal: 'aal1' | 'aal2') =>
  makeClaims({ estate_id: null, roles: [], household_id: null, aal });

describe('resolvePlatformGuard', () => {
  it('sends signed-out visitors to the sign-in page, remembering the path', () => {
    expect(
      resolvePlatformGuard({ session: null, claims: null, nextAal: null }, false, '/platform'),
    ).toEqual({ redirect: '/masuk?redirect=%2Fplatform' });
  });

  it('sends accounts that are not platform admins to /403, whatever their estate roles', () => {
    const warga = makeAuthState({ claims: makeClaims({ roles: ['warga'], aal: 'aal2' }) });
    const board = makeAuthState({ claims: makeClaims({ roles: ['super_admin'], aal: 'aal2' }) });
    expect(resolvePlatformGuard(warga, false, '/platform')).toEqual({ redirect: '/403' });
    expect(resolvePlatformGuard(board, false, '/platform')).toEqual({ redirect: '/403' });
  });

  it('lets an aal2 platform admin without an estate in', () => {
    const auth = makeAuthState({ claims: platformClaims('aal2'), nextAal: 'aal2' });
    expect(resolvePlatformGuard(auth, true, '/platform')).toBeNull();
  });

  it('asks an enrolled admin on an aal1 session to verify', () => {
    const auth = makeAuthState({ claims: platformClaims('aal1'), nextAal: 'aal2' });
    expect(resolvePlatformGuard(auth, true, '/platform')).toEqual({
      redirect: '/mfa-verifikasi?redirect=%2Fplatform',
    });
  });

  it('sends an admin without a second factor to the top-level enrolment page, not the estate one', () => {
    const auth = makeAuthState({ claims: platformClaims('aal1'), nextAal: 'aal1' });
    expect(resolvePlatformGuard(auth, true, '/platform')).toEqual({
      redirect: '/platform/mfa?redirect=%2Fplatform',
    });
  });
});

describe('resolvePlatformMfaGuard', () => {
  it('requires a session and platform admin status', () => {
    expect(resolvePlatformMfaGuard({ session: null, claims: null, nextAal: null }, false, '/platform')).toEqual({
      redirect: '/masuk?redirect=%2Fplatform%2Fmfa',
    });
    const auth = makeAuthState({ claims: platformClaims('aal1'), nextAal: 'aal1' });
    expect(resolvePlatformMfaGuard(auth, false, '/platform')).toEqual({ redirect: '/403' });
  });

  it('shows enrolment only when there is no factor yet', () => {
    const fresh = makeAuthState({ claims: platformClaims('aal1'), nextAal: 'aal1' });
    expect(resolvePlatformMfaGuard(fresh, true, '/platform')).toBeNull();

    const enrolled = makeAuthState({ claims: platformClaims('aal1'), nextAal: 'aal2' });
    expect(resolvePlatformMfaGuard(enrolled, true, '/platform')).toEqual({
      redirect: '/mfa-verifikasi?redirect=%2Fplatform',
    });

    const verified = makeAuthState({ claims: platformClaims('aal2'), nextAal: 'aal2' });
    expect(resolvePlatformMfaGuard(verified, true, '/platform')).toEqual({ redirect: '/platform' });
  });
});

describe('platformRedirectTarget', () => {
  it('only returns console paths', () => {
    expect(platformRedirectTarget(undefined)).toBe('/platform');
    expect(platformRedirectTarget('/platform')).toBe('/platform');
    expect(platformRedirectTarget('/platform/mfa')).toBe('/platform/mfa');
    expect(platformRedirectTarget('/admin')).toBe('/platform');
    expect(platformRedirectTarget('//evil.example')).toBe('/platform');
    expect(platformRedirectTarget('/platformer')).toBe('/platform');
  });
});

describe('platform navigation area', () => {
  it('shows one "Perumahan" group to an account with no estate claims', () => {
    const groups = filterNav(PLATFORM_NAV, 'platform', platformClaims('aal2'));
    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.to)).toEqual(['/platform']);
    expect(canAccessPath('platform', platformClaims('aal2'), '/platform')).toBe(true);
  });

  it('leaves the admin area filtering untouched', () => {
    const warga = makeClaims({ roles: ['warga'] });
    expect(canAccessPath('admin', warga, '/admin/pengaturan/peran')).toBe(false);
    expect(canAccessPath('admin', makeClaims({ roles: ['super_admin'] }), '/admin/pengaturan/peran')).toBe(true);
  });
});
