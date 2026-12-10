import { createFileRoute } from '@tanstack/react-router';
import { PaymentVerificationQueuePage } from '@/features/billing/PaymentVerificationQueuePage';

export const Route = createFileRoute('/_admin/admin/tagihan/verifikasi')({
  component: PaymentVerificationQueuePage,
});
