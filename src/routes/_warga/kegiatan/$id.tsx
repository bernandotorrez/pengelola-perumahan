import { createFileRoute } from '@tanstack/react-router';
import { EventDetailPage } from '@/features/events/EventDetailPage';

export const Route = createFileRoute('/_warga/kegiatan/$id')({ component: EventDetailRoute });

function EventDetailRoute() {
  return <EventDetailPage id={Route.useParams().id} />;
}
