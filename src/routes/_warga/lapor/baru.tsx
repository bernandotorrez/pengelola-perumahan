import { createFileRoute } from '@tanstack/react-router';
import { CreateReportPage } from '@/features/reports/CreateReportPage';

export const Route = createFileRoute('/_warga/lapor/baru')({ component: CreateReportPage });
