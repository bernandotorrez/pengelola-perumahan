import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { AdminAppShell } from '@/components/layout/AppShell';
import { resolveGuard } from '@/features/auth/guards';
import {
  useNotificationsRealtime,
  useUnreadNotificationsCount,
} from '@/features/notifications/useNotifications';
import { ensureAuthLoaded } from '@/features/auth/session';

export const Route = createFileRoute('/_admin')({
  beforeLoad: async ({ location }) => {
    const auth = await ensureAuthLoaded();
    const res = resolveGuard(auth, 'admin', location.pathname);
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
