import { createFileRoute } from '@tanstack/react-router';
import { EmergencyStatusPage } from '@/features/panic/EmergencyStatusPage';

export const Route = createFileRoute('/_warga/darurat/$id')({
  component: EmergencyStatusRoute,
});

function EmergencyStatusRoute() {
  const { id } = Route.useParams();
  return <EmergencyStatusPage key={id} id={id} />;
}
