import { lazy, Suspense } from 'react';
import { createFileRoute, Outlet, redirect, useLocation, useMatch } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { AdminAppShell, WargaAppShell } from '@/components/layout/AppShell';
import { BOARD_MENU_SEARCH } from '@/components/layout/sharedMenuSearch';
import { resolveGuard } from '@/features/auth/guards';
import { ensureAuthLoaded } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';
import { shouldShowLanding } from '@/features/landing/showLanding';
import {
  useNotificationsRealtime,
  useUnreadNotificationsCount,
} from '@/features/notifications/useNotifications';
import { isBoard } from '@/lib/permissions';
import { currentTenantSlug } from '@/lib/tenant';

// Only visitors of the platform host ever need it, so it stays out of the app's own bundle.
const LandingPage = lazy(() =>
  import('@/features/landing/LandingPage').then((m) => ({ default: m.LandingPage })),
);

export const Route = createFileRoute('/_warga')({
  beforeLoad: async ({ location }) => {
    const auth = await ensureAuthLoaded();
    if (landingVisible(Boolean(auth.session), location.pathname)) return;
    const res = resolveGuard(auth, 'warga', location.pathname);
    if (res) {
      throw redirect({ href: res.redirect });
    }
  },
  component: WargaLayout,
  errorComponent: RouteErrorBoundary,
});

/** The platform host's "/" is the public landing page: no session, no estate, no redirect to sign-in. */
function landingVisible(hasSession: boolean, pathname: string): boolean {
  return shouldShowLanding({ hasSession, pathname, tenantSlug: currentTenantSlug() });
}

function WargaLayout() {
  const { session } = useAuth();
  const pathname = useLocation({ select: (location) => location.pathname });
  if (landingVisible(Boolean(session), pathname)) {
    return (
      <Suspense fallback={null}>
        <LandingPage />
      </Suspense>
    );
  }
  return <WargaShell />;
}

function WargaShell() {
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
