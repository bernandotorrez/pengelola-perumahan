import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { RouteFocus } from '@/components/layout/RouteFocus';
import { SkipLink } from '@/components/layout/SkipLink';
import type { AuthState } from '@/features/auth/types';
import { EstateMismatchGate } from '@/features/tenant/EstateMismatchGate';
import type { QueryClient } from '@tanstack/react-query';

export interface RouterContext {
  queryClient: QueryClient;
  auth: AuthState;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  errorComponent: RouteErrorBoundary,
});

function RootLayout() {
  return (
    <>
      <SkipLink />
      <RouteFocus />
      <EstateMismatchGate>
        <Outlet />
      </EstateMismatchGate>
    </>
  );
}
