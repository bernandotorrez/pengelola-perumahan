import { createFileRoute } from '@tanstack/react-router';
import { BillingRatesPage } from '@/features/billing/BillingRatesPage';

export const Route = createFileRoute('/_admin/admin/tagihan/tarif')({
  component: BillingRatesPage,
});
