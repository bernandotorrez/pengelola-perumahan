import { createFileRoute } from '@tanstack/react-router';
import { AdminReportsPage } from '@/features/reports/AdminReportsPage';

export const Route = createFileRoute('/_admin/admin/laporan/')({ component: AdminReportsPage });
