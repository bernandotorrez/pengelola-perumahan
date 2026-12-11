import { createFileRoute } from '@tanstack/react-router';
import { VisitorPassDetailPage } from '@/features/visitors/VisitorPassDetailPage';

function VisitorPassDetailRoute() {
  return <VisitorPassDetailPage passId={Route.useParams().id} />;
}

export const Route = createFileRoute('/_warga/tamu/$id')({
  component: VisitorPassDetailRoute,
});
