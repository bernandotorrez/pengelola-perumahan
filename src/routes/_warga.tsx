import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { WargaAppShell } from '@/components/layout/AppShell';

export const Route = createFileRoute('/_warga')({
  component: WargaLayout,
  errorComponent: RouteErrorBoundary,
});

function WargaLayout() {
  return (
    <WargaAppShell>
      <Outlet />
    </WargaAppShell>
  );
}
