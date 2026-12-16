import { createFileRoute } from '@tanstack/react-router';
import { ComponentExemptionsPage } from '@/features/billing/ComponentExemptionsPage';

export const Route = createFileRoute('/_admin/admin/tagihan/pengecualian')({
  component: ComponentExemptionsPage,
});
