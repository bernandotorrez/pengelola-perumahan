import { createFileRoute } from '@tanstack/react-router';
import { ReceiptDetailPage } from '@/features/billing/ReceiptDetailPage';

function ReceiptRoute() {
  const { id } = Route.useParams();
  return <ReceiptDetailPage receiptId={id} />;
}

export const Route = createFileRoute('/_warga/kuitansi/$id')({
  component: ReceiptRoute,
});
