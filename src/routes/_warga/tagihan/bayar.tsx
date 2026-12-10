import { createFileRoute } from '@tanstack/react-router';
import { PayBillsWizardPage } from '@/features/billing/PayBillsWizardPage';

export const Route = createFileRoute('/_warga/tagihan/bayar')({
  component: PayBillsWizardPage,
});
