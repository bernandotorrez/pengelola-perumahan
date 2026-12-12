import { createFileRoute } from '@tanstack/react-router';
import { ReportListPage } from '@/features/reports/ReportListPage';

export const Route = createFileRoute('/_warga/lapor/')({ component: ReportListPage });
