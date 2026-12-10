import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';

export const Route = createFileRoute('/_security')({
  component: SecurityLayout,
  errorComponent: RouteErrorBoundary,
});

function SecurityLayout() {
  return (
    <div data-theme="dark" className="min-h-screen bg-bg text-text">
      <main id="main" className="mx-auto max-w-[640px] px-4 py-4">
        <Outlet />
      </main>
    </div>
  );
}
