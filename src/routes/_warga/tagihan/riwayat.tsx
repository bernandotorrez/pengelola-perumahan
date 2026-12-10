import { createFileRoute } from '@tanstack/react-router';
import { ResidentPaymentHistoryPage } from '@/features/billing/ResidentPaymentHistoryPage';

export const Route = createFileRoute('/_warga/tagihan/riwayat')({
  component: ResidentPaymentHistoryPage,
});
