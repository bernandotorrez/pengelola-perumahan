import { createFileRoute } from '@tanstack/react-router';
import { FinanceReportsPage } from '@/features/finance/FinanceReportsPage';

export const Route = createFileRoute('/_admin/admin/kas/laporan')({
  component: FinanceReportsPage,
});
