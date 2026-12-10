import { createFileRoute } from '@tanstack/react-router';
import { AdminBillsPage } from '@/features/billing/AdminBillsPage';

export const Route = createFileRoute('/_admin/admin/tagihan/')({
  component: AdminBillsPage,
});
