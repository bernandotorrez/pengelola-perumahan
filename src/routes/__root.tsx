import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import type { AuthState } from '@/features/auth/types';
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
  return <Outlet />;
}
