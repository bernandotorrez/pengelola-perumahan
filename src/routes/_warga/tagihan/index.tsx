import { createFileRoute } from '@tanstack/react-router';
import { ResidentBillsPage } from '@/features/billing/ResidentBillsPage';

export const Route = createFileRoute('/_warga/tagihan/')({
  component: ResidentBillsPage,
});
