import { createFileRoute, Outlet } from '@tanstack/react-router';
import { RouteErrorBoundary } from '@/components/common/RouteErrorBoundary';

export const Route = createFileRoute('/_warga')({
  component: WargaLayout,
  errorComponent: RouteErrorBoundary,
});

function WargaLayout() {
  return (
    <div className="min-h-screen bg-bg text-text">
      <main id="main" className="mx-auto max-w-[1120px] px-4 py-4">
        <Outlet />
      </main>
    </div>
  );
}
