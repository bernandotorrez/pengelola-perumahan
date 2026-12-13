import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { PlatformAppShell } from '@/components/layout/AppShell';
import { ensureAuthLoaded } from '@/features/auth/session';
import { resolvePlatformGuard } from '@/features/platform/guard';
import { platformAdminQuery } from '@/features/platform/session';

// The console is outside _warga/_admin on purpose: a platform admin has no estate in the JWT, so the estate
// guards would send the account to /daftar/kode. This guard has its own checks (session, is_platform_admin, aal2).
export const Route = createFileRoute('/platform')({
  beforeLoad: async ({ context, location }) => {
    const auth = await ensureAuthLoaded();
    const isPlatformAdmin = auth.session
      ? await context.queryClient.fetchQuery(platformAdminQuery(auth.session.user.id))
      : false;
    const res = resolvePlatformGuard(auth, isPlatformAdmin, location.pathname);
    if (res) throw redirect({ href: res.redirect });
  },
  component: PlatformLayout,
  errorComponent: RouteErrorBoundary,
});

function PlatformLayout() {
  return (
    <PlatformAppShell>
      <Outlet />
    </PlatformAppShell>
  );
}
