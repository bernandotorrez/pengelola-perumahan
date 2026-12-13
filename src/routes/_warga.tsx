import { createFileRoute, Outlet, redirect, useMatch } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { AdminAppShell, WargaAppShell } from '@/components/layout/AppShell';
import { BOARD_MENU_SEARCH } from '@/components/layout/sharedMenuSearch';
import { resolveGuard } from '@/features/auth/guards';
import { ensureAuthLoaded } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';
import {
  useNotificationsRealtime,
  useUnreadNotificationsCount,
} from '@/features/notifications/useNotifications';
import { isBoard } from '@/lib/permissions';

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
  const { claims } = useAuth();
  const accountMenu = useMatch({
    from: '/_warga/akun',
    shouldThrow: false,
    select: (match) => match.search.menu,
  });
  const notificationsMenu = useMatch({
    from: '/_warga/notifikasi',
    shouldThrow: false,
    select: (match) => match.search.menu,
  });
  useNotificationsRealtime();
  const { data: unreadCount = 0 } = useUnreadNotificationsCount();

  const keepBoardMenu =
    (accountMenu ?? notificationsMenu) === BOARD_MENU_SEARCH.menu &&
    claims?.estate_id &&
    claims.aal === 'aal2' &&
    isBoard(claims);
  const Shell = keepBoardMenu ? AdminAppShell : WargaAppShell;

  return (
    <Shell unreadNotifications={unreadCount}>
      <Outlet />
    </Shell>
  );
}
