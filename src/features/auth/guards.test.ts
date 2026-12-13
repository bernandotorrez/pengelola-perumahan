import { describe, expect, it } from 'vitest';
import { makeAuthState, makeClaims } from '@/test/factories';
import { resolveGuard } from './guards';

describe('resolveGuard', () => {
  it('redirects unauthenticated users to /masuk with redirect param', () => {
    expect(
      resolveGuard({ session: null, claims: null, nextAal: null }, 'warga', '/tagihan'),
    ).toEqual({
      redirect: '/masuk?redirect=%2Ftagihan',
    });
  });

  it('redirects users without estate_id to /daftar/kode', () => {
    const auth = makeAuthState({ claims: makeClaims({ estate_id: null, roles: [] }) });
    expect(resolveGuard(auth, 'warga', '/')).toEqual({ redirect: '/daftar/kode' });
  });

  it('redirects pending residents in warga area to /menunggu-verifikasi', () => {
    const auth = makeAuthState({ claims: makeClaims({ roles: [] }) });
    expect(resolveGuard(auth, 'warga', '/')).toEqual({ redirect: '/menunggu-verifikasi' });
  });

  it('allows board/security/warga into warga area', () => {
    const auth = makeAuthState({ claims: makeClaims({ roles: ['warga'] }) });
    expect(resolveGuard(auth, 'warga', '/')).toBeNull();
  });

  it('lets a non-resident owner reach billing without opening family data', () => {
    const owner = makeAuthState({ claims: makeClaims({ roles: [], owned_unit_ids: ['unit-1'] }) });
    expect(resolveGuard(owner, 'warga', '/')).toEqual({ redirect: '/tagihan' });
    expect(resolveGuard(owner, 'warga', '/tagihan')).toBeNull();
    expect(resolveGuard(owner, 'warga', '/tagihan/riwayat')).toBeNull();
    expect(resolveGuard(owner, 'warga', '/keluarga')).toEqual({ redirect: '/403' });
  });

  it('redirects non-board users out of admin to /403 and aal1 board users to MFA setup/challenge', () => {
    const warga = makeAuthState({ claims: makeClaims({ roles: ['warga'] }) });
    expect(resolveGuard(warga, 'admin', '/admin')).toEqual({ redirect: '/403' });

    const rtAal1 = makeAuthState({
      claims: makeClaims({ roles: ['ketua_rt'], aal: 'aal1' }),
      nextAal: 'aal1',
    });
    expect(resolveGuard(rtAal1, 'admin', '/admin')).toEqual({
      redirect: '/akun/keamanan/mfa?redirect=%2Fadmin',
    });

    const rtWithFactor = makeAuthState({
      claims: makeClaims({ roles: ['ketua_rt'], aal: 'aal1' }),
      nextAal: 'aal2',
    });
    expect(resolveGuard(rtWithFactor, 'admin', '/admin')).toEqual({
      redirect: '/mfa-verifikasi?redirect=%2Fadmin',
    });

    const rtAal2 = makeAuthState({
      claims: makeClaims({ roles: ['ketua_rt'], aal: 'aal2' }),
      nextAal: 'aal2',
    });
    expect(resolveGuard(rtAal2, 'admin', '/admin')).toBeNull();
  });

  it('allows only security or koordinator_security in security area', () => {
    const warga = makeAuthState({ claims: makeClaims({ roles: ['warga'] }) });
    expect(resolveGuard(warga, 'security', '/security')).toEqual({ redirect: '/403' });

    const sec = makeAuthState({ claims: makeClaims({ roles: ['security'] }) });
    expect(resolveGuard(sec, 'security', '/security')).toBeNull();
  });
});

describe('resolveGuard admin role pages', () => {
  it('sends board members away from admin pages their role may not open', () => {
    const treasurer = makeAuthState({ claims: makeClaims({ roles: ['bendahara'], aal: 'aal2' }) });
    expect(resolveGuard(treasurer, 'admin', '/admin/tagihan/tarif')).toBeNull();
    expect(resolveGuard(treasurer, 'admin', '/admin/pengaturan/peran')).toEqual({ redirect: '/403' });
    const admin = makeAuthState({ claims: makeClaims({ roles: ['super_admin'], aal: 'aal2' }) });
    expect(resolveGuard(admin, 'admin', '/admin/pengaturan/peran')).toBeNull();
  });
});

describe('resolveGuard with page denies (D43)', () => {
  const treasurer = makeAuthState({ claims: makeClaims({ roles: ['bendahara'], aal: 'aal2' }) });
  const denies = [{ role: 'bendahara' as const, path: '/admin/kas' }];

  it('sends a role away from a page the estate hid from it', () => {
    expect(resolveGuard(treasurer, 'admin', '/admin/kas', denies)).toEqual({ redirect: '/403' });
    expect(resolveGuard(treasurer, 'admin', '/admin/kas/laporan', denies)).toBeNull();
  });

  it('keeps the defaults when no denies are given or the list is empty (fail open)', () => {
    expect(resolveGuard(treasurer, 'admin', '/admin/kas')).toBeNull();
    expect(resolveGuard(treasurer, 'admin', '/admin/kas', [])).toBeNull();
  });

  it('never locks super_admin out, even from a denied pair or protected page', () => {
    const admin = makeAuthState({ claims: makeClaims({ roles: ['super_admin'], aal: 'aal2' }) });
    expect(
      resolveGuard(admin, 'admin', '/admin/pengaturan/peran', [
        { role: 'super_admin', path: '/admin/pengaturan/peran' },
      ]),
    ).toBeNull();
  });

  it('still checks MFA before looking at denies', () => {
    const aal1 = makeAuthState({
      claims: makeClaims({ roles: ['bendahara'], aal: 'aal1' }),
      nextAal: 'aal2',
    });
    expect(resolveGuard(aal1, 'admin', '/admin/kas', denies)).toEqual({
      redirect: '/mfa-verifikasi?redirect=%2Fadmin%2Fkas',
    });
  });
});
