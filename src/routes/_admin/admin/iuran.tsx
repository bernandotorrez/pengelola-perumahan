import { createFileRoute } from '@tanstack/react-router';
import { LeviesPage } from '@/features/billing/LeviesPage';

export const Route = createFileRoute('/_admin/admin/iuran')({
  component: LeviesPage,
});
