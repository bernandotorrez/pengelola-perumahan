import { useAuth } from '@/features/auth/useAuth';
import { ADMIN_ACCESS, mayOpenAdminPath } from '@/components/layout/navigation';
import { useCachedPageAccessDenies } from '@/features/rbac/usePageAccessDenies';
import { hasAnyRole } from '@/lib/permissions';

const TICKET_MANAGERS = ['super_admin', 'ketua_rw', 'sekretaris'] as const;

/** Role checks for facility, maintenance and vendor screens. The server re-checks every write. */
export function useOperationsAccess() {
  const { claims, session } = useAuth();
  const mfa = claims?.aal === 'aal2';
  const userId = session?.user.id ?? '';
  const denies = useCachedPageAccessDenies(claims?.estate_id ?? '');
  return {
    estateId: claims?.estate_id ?? '',
    /** Menu-level access (defaults narrowed by the estate's page denies): lets a screen render a plain label instead of a link to a page the role is redirected away from. */
    canOpen: (path: string) =>
      ADMIN_ACCESS[path] !== undefined && mayOpenAdminPath(claims, path, denies),
    userId,
    /** Keeps cached data from leaking across sessions, role changes and MFA upgrades. */
    scope: [userId, claims?.claims_version, claims?.aal] as const,
    canManageOperations: mfa && hasAnyRole(claims, ['super_admin', 'sekretaris']),
    canManageTickets: mfa && hasAnyRole(claims, TICKET_MANAGERS),
    canCreateTicket:
      mfa &&
      hasAnyRole(claims, [
        'super_admin',
        'ketua_rw',
        'ketua_rt',
        'bendahara',
        'sekretaris',
        'koordinator_security',
      ]),
    canRecordExpense: mfa && hasAnyRole(claims, ['super_admin', 'bendahara']),
    canReadBank: mfa && hasAnyRole(claims, ['super_admin', 'bendahara', 'ketua_rw']),
    canWriteBank: mfa && hasAnyRole(claims, ['super_admin', 'sekretaris', 'bendahara']),
    canRate: mfa && hasAnyRole(claims, [
      'super_admin',
      'ketua_rw',
      'ketua_rt',
      'bendahara',
      'sekretaris',
      'koordinator_security',
    ]),
  };
}
