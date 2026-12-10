import { createFileRoute } from '@tanstack/react-router';
import { PublicReceiptVerifyPage } from '@/features/billing/PublicReceiptVerifyPage';

function PublicVerifyRoute() {
  const { code } = Route.useParams();
  return <PublicReceiptVerifyPage code={code} />;
}

export const Route = createFileRoute('/verifikasi/kuitansi/$code')({
  component: PublicVerifyRoute,
});
