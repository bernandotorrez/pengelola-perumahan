import { createFileRoute } from '@tanstack/react-router';
import { ComponentReportPage } from '@/features/billing/ComponentReportPage';

export const Route = createFileRoute('/_admin/admin/tagihan/komponen')({
  component: ComponentReportPage,
});
