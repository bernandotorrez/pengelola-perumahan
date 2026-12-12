import { createFileRoute } from '@tanstack/react-router';
import { AssetDetailPage } from '@/features/assets/AssetDetailPage';

export const Route = createFileRoute('/_warga/aset/$id')({
  component: AssetDetailRoute,
});

function AssetDetailRoute() {
  return <AssetDetailPage assetId={Route.useParams().id} />;
}
