import { createFileRoute } from '@tanstack/react-router';
import { ResidentCashSummaryPage } from '@/features/finance/ResidentCashSummaryPage';

export const Route = createFileRoute('/_warga/kas')({
  component: ResidentCashSummaryPage,
});
