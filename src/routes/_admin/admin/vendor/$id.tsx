import { createFileRoute } from '@tanstack/react-router';
import { VendorDetailPage } from '@/features/vendors/VendorDetailPage';

export const Route = createFileRoute('/_admin/admin/vendor/$id')({
  component: function VendorRoute() {
    const { id } = Route.useParams();
    return <VendorDetailPage id={id} />;
  },
});
