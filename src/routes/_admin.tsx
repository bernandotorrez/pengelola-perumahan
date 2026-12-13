import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { AdminAppShell } from '@/components/layout/AppShell';
import { resolveGuard } from '@/features/auth/guards';
import {
  useNotificationsRealtime,
  useUnreadNotificationsCount,
} from '@/features/notifications/useNotifications';
import { ensureAuthLoaded } from '@/features/auth/session';
import { loadPageDenies } from '@/features/rbac/api';
import { hasRole, isBoard } from '@/lib/permissions';

export const Route = createFileRoute('/_admin')({
  beforeLoad: async ({ location, context }) => {
    const auth = await ensureAuthLoaded();
    // Estate page denies (D43) narrow the defaults. super_admin always passes, and a failed
    // fetch falls back to the defaults, so this never blocks anyone from their normal pages.
    const denies =
      auth.session &&
      auth.claims?.estate_id &&
      auth.claims.aal === 'aal2' &&
      isBoard(auth.claims) &&
      !hasRole(auth.claims, 'super_admin')
        ? await loadPageDenies(context.queryClient, auth.claims.estate_id)
        : [];
    const res = resolveGuard(auth, 'admin', location.pathname, denies);
    if (res) {
      throw redirect({ href: res.redirect });
    }
  },
  component: AdminLayout,
  errorComponent: RouteErrorBoundary,
});

function AdminLayout() {
  useNotificationsRealtime();
  const { data: unreadCount = 0 } = useUnreadNotificationsCount();
  return (
    <AdminAppShell unreadNotifications={unreadCount}>
      <Outlet />
    </AdminAppShell>
  );
}
