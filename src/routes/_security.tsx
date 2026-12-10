import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { SecurityAppShell } from '@/components/layout/AppShell';

export const Route = createFileRoute('/_security')({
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
