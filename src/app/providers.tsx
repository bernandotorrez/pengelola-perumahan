import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { usePushSounds } from '@/features/push/usePushSounds';
import { useCallback } from 'react';
import { InstallAppPrompt } from '@/components/common/InstallAppPrompt';
import { PwaUpdatePrompt } from '@/components/common/PwaUpdatePrompt';
import { RoleLabelsSync } from '@/features/approvals/RoleLabelsSync';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { AuthState } from '@/features/auth/types';
import { AuthProvider } from '@/features/auth/useAuth';
import { AppearanceProvider } from '@/features/settings/appearance/useAppearance';
import { TenantGate } from '@/features/tenant/TenantGate';
import { TenantProvider } from '@/features/tenant/TenantProvider';
import { queryClient } from './queryClient';
import { router } from './router';

export function Providers() {
  usePushSounds();
  const handleAuthChange = useCallback((auth: AuthState) => {
    router.update({
      context: {
        queryClient,
        auth,
      },
    });
    void router.invalidate();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TenantProvider>
        <TenantGate>
          <AuthProvider onAuthChange={handleAuthChange}>
            <AppearanceProvider>
              <TooltipProvider>
                <RouterProvider router={router} />
                <Toaster />
                <PwaUpdatePrompt />
                <RoleLabelsSync />
                <InstallAppPrompt />
              </TooltipProvider>
            </AppearanceProvider>
          </AuthProvider>
        </TenantGate>
      </TenantProvider>
    </QueryClientProvider>
  );
}
