import { createFileRoute } from '@tanstack/react-router';
import { TicketDetailPage } from '@/features/maintenance/TicketDetailPage';

export const Route = createFileRoute('/_admin/admin/maintenance/$id')({
  component: function MaintenanceTicketRoute() {
    const { id } = Route.useParams();
    return <TicketDetailPage id={id} />;
  },
});
