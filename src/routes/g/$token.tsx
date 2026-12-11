import { createFileRoute } from '@tanstack/react-router';
import { PublicVisitorPassPage } from '@/features/visitors/PublicVisitorPassPage';

function PublicVisitorPassRoute() {
  const { token } = Route.useParams();
  return <PublicVisitorPassPage token={token} />;
}

export const Route = createFileRoute('/g/$token')({
  component: PublicVisitorPassRoute,
});
