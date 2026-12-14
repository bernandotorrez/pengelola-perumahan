import { createFileRoute, redirect } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { resolveGuard } from '@/features/auth/guards';
import { ensureAuthLoaded, loadAuthState } from '@/features/auth/session';
import { SecurityTvPage } from '@/features/security-tv/SecurityTvPage';

const RESTORE_ATTEMPTS = 6;
const RESTORE_DELAY_MS = 5_000;

function hasStoredLogin() {
  try {
    return Object.keys(localStorage).some(
      (key) => key.startsWith('sb-') && key.endsWith('-auth-token'),
    );
  } catch {
    return false;
  }
}

/**
 * A TV that boots before its network is ready cannot renew the saved login yet. Wait and retry
 * instead of sending it to the login form, which nobody can fill in on a wall-mounted screen.
 */
async function restoreStoredLogin(auth: Awaited<ReturnType<typeof ensureAuthLoaded>>) {
  let current = auth;
  for (
    let attempt = 0;
    attempt < RESTORE_ATTEMPTS && !current.session && hasStoredLogin();
    attempt += 1
  ) {
    await new Promise((resolve) => setTimeout(resolve, RESTORE_DELAY_MS));
    current = await loadAuthState();
  }
  return current;
}

// A standalone screen for the TV in the guard post: no sidebar, only security roles may open it.
export const Route = createFileRoute('/tv-satpam')({
  beforeLoad: async ({ location }) => {
    const auth = await restoreStoredLogin(await ensureAuthLoaded());
    const res = resolveGuard(auth, 'security', location.pathname);
    if (res) throw redirect({ href: res.redirect });
  },
  component: SecurityTvPage,
  errorComponent: RouteErrorBoundary,
});
