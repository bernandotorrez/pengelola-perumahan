import { createFileRoute } from '@tanstack/react-router';
import { InstallmentOverviewPage } from '@/features/billing/InstallmentOverviewPage';

export const Route = createFileRoute('/_admin/admin/tagihan/cicilan')({
  component: InstallmentOverviewPage,
});
