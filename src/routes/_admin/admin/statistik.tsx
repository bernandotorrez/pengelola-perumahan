import { createFileRoute } from '@tanstack/react-router';
import { PopulationStatsPage } from '@/features/residents/PopulationStatsPage';

export const Route = createFileRoute('/_admin/admin/statistik')({
  component: PopulationStatsPage,
});
