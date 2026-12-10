import { createRouter } from '@tanstack/react-router';
import { queryClient } from './queryClient';
import { defaultAuthState } from '@/features/auth/types';
import { routeTree } from '../routeTree.gen';

export const router = createRouter({
  routeTree,
  context: {
    queryClient,
    auth: defaultAuthState,
  },
  defaultPreload: 'intent',
  defaultPreloadStaleTime: 0,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
