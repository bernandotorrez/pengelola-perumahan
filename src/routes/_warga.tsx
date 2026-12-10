import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { WargaAppShell } from '@/components/layout/AppShell';
import { resolveGuard } from '@/features/auth/guards';
import { ensureAuthLoaded } from '@/features/auth/session';
import {
  useNotificationsRealtime,
  useUnreadNotificationsCount,
} from '@/features/notifications/useNotifications';

export const Route = createFileRoute('/_warga')({
  beforeLoad: async ({ location }) => {
    const auth = await ensureAuthLoaded();
    const res = resolveGuard(auth, 'warga', location.pathname);
    if (res) {
      throw redirect({ href: res.redirect });
    }
  },
  component: WargaLayout,
  errorComponent: RouteErrorBoundary,
});

function WargaLayout() {
  useNotificationsRealtime();
  const { data: unreadCount = 0 } = useUnreadNotificationsCount();

  return (
    <WargaAppShell unreadNotifications={unreadCount}>
      <Outlet />
    </WargaAppShell>
  );
}
