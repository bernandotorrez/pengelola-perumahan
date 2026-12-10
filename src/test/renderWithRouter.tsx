import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import '@/app/i18n';
import { RouteFocus } from '@/components/layout/RouteFocus';

export function renderWithRouter(
  ui: ReactNode,
  options: { path?: string; extraRoutes?: Record<string, () => ReactNode> } = {},
) {
  const { path = '/', extraRoutes = {} } = options;
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  const rootRoute = createRootRoute({
    component: () => (
      <>
        <RouteFocus />
        <Outlet />
      </>
    ),
  });

  const paths = new Set([path, '/', '/tagihan', '/info', '/akun', '/darurat', ...Object.keys(extraRoutes)]);

  const childRoutes = Array.from(paths).map((routePath) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: routePath,
      component: () => {
        const Custom = extraRoutes[routePath];
        return Custom ? <>{Custom()}</> : <>{ui}</>;
      },
    }),
  );

  const routeTree = rootRoute.addChildren(childRoutes);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });

  return {
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}
