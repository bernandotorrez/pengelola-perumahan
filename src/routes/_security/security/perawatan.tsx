import { createFileRoute } from '@tanstack/react-router';
import { SecurityReportPage } from '@/features/maintenance/SecurityReportPage';

export const Route = createFileRoute('/_security/security/perawatan')({
  component: SecurityReportPage,
});
