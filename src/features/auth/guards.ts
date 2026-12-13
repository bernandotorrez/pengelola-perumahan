import { hasAnyRole, hasRole, isBoard } from '@/lib/permissions';
import { canAccessPath, type PageDeny } from '@/components/layout/navigation';
import type { AuthState } from './types';

export type GuardArea = 'warga' | 'admin' | 'security';

export function resolveGuard(
  auth: Pick<AuthState, 'session' | 'claims' | 'nextAal'>,
  area: GuardArea,
  pathname: string,
  /** The estate's page denies (D43); empty or absent means the defaults apply. */
  denies?: readonly PageDeny[],
): { redirect: string } | null {
  if (!auth.session) {
    return { redirect: `/masuk?redirect=${encodeURIComponent(pathname)}` };
  }

  if (!auth.claims || auth.claims.estate_id === null) {
    return { redirect: '/daftar/kode' };
  }

  if (area === 'warga') {
    const allowed =
      hasRole(auth.claims, 'warga') || isBoard(auth.claims) || hasRole(auth.claims, 'security');
    if (allowed) return null;
    if (auth.claims.owned_unit_ids.length) {
      if (pathname === '/') return { redirect: '/tagihan' };
      return /^\/(tagihan|kuitansi|akun|notifikasi)(?:\/|$)/.test(pathname)
        ? null
        : { redirect: '/403' };
    }
    return { redirect: '/menunggu-verifikasi' };
  }

  if (area === 'admin') {
    if (!isBoard(auth.claims)) {
      return { redirect: '/403' };
    }
    if (auth.claims.aal !== 'aal2') {
      const encoded = encodeURIComponent(pathname);
      if (auth.nextAal === 'aal2') {
        return { redirect: `/mfa-verifikasi?redirect=${encoded}` };
      }
      return { redirect: `/akun/keamanan/mfa?redirect=${encoded}` };
    }
    return canAccessPath('admin', auth.claims, pathname, denies) ? null : { redirect: '/403' };
  }

  if (area === 'security') {
    if (!hasAnyRole(auth.claims, ['security', 'koordinator_security'])) {
      return { redirect: '/403' };
    }
    return null;
  }

  return null;
}
