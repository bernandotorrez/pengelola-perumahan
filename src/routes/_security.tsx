import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { SecurityAppShell } from '@/components/layout/AppShell';
import { resolveGuard } from '@/features/auth/guards';
import { ensureAuthLoaded } from '@/features/auth/session';

export const Route = createFileRoute('/_security')({
  beforeLoad: async ({ location }) => {
    const auth = await ensureAuthLoaded();
    const res = resolveGuard(auth, 'security', location.pathname);
    if (res) {
      throw redirect({ href: res.redirect });
    }
  },
  component: SecurityLayout,
  errorComponent: RouteErrorBoundary,
});

function SecurityLayout() {
  return (
    <SecurityAppShell>
      <Outlet />
    </SecurityAppShell>
  );
}
