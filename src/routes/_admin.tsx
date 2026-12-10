import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';
import { AdminAppShell } from '@/components/layout/AppShell';

export const Route = createFileRoute('/_admin')({
  component: AdminLayout,
  errorComponent: RouteErrorBoundary,
});

function AdminLayout() {
  return (
    <AdminAppShell>
      <Outlet />
    </AdminAppShell>
  );
}
