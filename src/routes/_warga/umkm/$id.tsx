import { createFileRoute } from '@tanstack/react-router';
import { requireBusinessResident } from '@/features/umkm/access';
import { BusinessDetailPage } from '@/features/umkm/BusinessDetailPage';

export const Route = createFileRoute('/_warga/umkm/$id')({
  beforeLoad: requireBusinessResident,
  component: BusinessDetailRoute,
});

function BusinessDetailRoute() {
  return <BusinessDetailPage businessId={Route.useParams().id} />;
}
