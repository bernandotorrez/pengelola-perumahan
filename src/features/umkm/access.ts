import { redirect } from '@tanstack/react-router';
import { ensureAuthLoaded } from '@/features/auth/session';
import { hasAnyRole, hasRole } from '@/lib/permissions';

export async function requireBusinessResident() {
  const { claims } = await ensureAuthLoaded();
  if (!hasRole(claims, 'warga')) throw redirect({ to: '/403' });
}

export async function requireBusinessModerator() {
  const { claims } = await ensureAuthLoaded();
  if (!hasAnyRole(claims, ['sekretaris', 'ketua_rw', 'super_admin']))
    throw redirect({ to: '/403' });
}
