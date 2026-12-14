import { createFileRoute, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { resolveGuard } from '@/features/auth/guards';
import { ensureAuthLoaded } from '@/features/auth/session';
import { SecurityTvPage } from '@/features/security-tv/SecurityTvPage';

// A standalone screen for the TV in the guard post: no sidebar, only security roles may open it.
export const Route = createFileRoute('/tv-satpam')({
  beforeLoad: async ({ location }) => {
    const auth = await ensureAuthLoaded();
    const res = resolveGuard(auth, 'security', location.pathname);
    if (res) throw redirect({ href: res.redirect });
  },
  component: SecurityTvPage,
  errorComponent: RouteErrorBoundary,
});
