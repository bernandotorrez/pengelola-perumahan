import { createFileRoute } from '@tanstack/react-router';
import { ComplianceDashboardPage } from '@/features/finance/ComplianceDashboardPage';

export const Route = createFileRoute('/_admin/admin/kepatuhan')({
  component: ComplianceDashboardPage,
});
