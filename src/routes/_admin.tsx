import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';

export const Route = createFileRoute('/_admin')({
  component: AdminLayout,
  errorComponent: RouteErrorBoundary,
});

function AdminLayout() {
  return (
    <div className="min-h-screen bg-bg text-text">
      <main id="main" className="mx-auto max-w-[1280px] p-4 lg:p-6">
        <Outlet />
      </main>
    </div>
  );
}
