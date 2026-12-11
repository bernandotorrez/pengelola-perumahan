import { createFileRoute } from '@tanstack/react-router';
import { PanicIncidentPage } from '@/features/panic-response/PanicIncidentPage';

export const Route = createFileRoute('/_security/security/panic/$id')({
  component: SecurityPanicIncidentRoute,
});

function SecurityPanicIncidentRoute() {
  const { id } = Route.useParams();
  return <PanicIncidentPage id={id} area="security" />;
}
