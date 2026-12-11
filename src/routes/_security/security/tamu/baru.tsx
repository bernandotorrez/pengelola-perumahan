import { createFileRoute } from '@tanstack/react-router';
import { NewGateVisitorPage } from '@/features/visitors/NewGateVisitorPage';

export const Route = createFileRoute('/_security/security/tamu/baru')({
  validateSearch: (search: Record<string, unknown>): { mode?: 'kurir' } =>
    search.mode === 'kurir' ? { mode: 'kurir' } : {},
  component: GateVisitorRoute,
});

function GateVisitorRoute() {
  const { mode } = Route.useSearch();
  return <NewGateVisitorPage key={mode ?? 'walk-in'} quick={mode === 'kurir'} />;
}
