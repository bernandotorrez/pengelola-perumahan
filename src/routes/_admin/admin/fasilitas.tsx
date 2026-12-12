import { createFileRoute } from '@tanstack/react-router';
import { AdminFacilitiesPage } from '@/features/facilities/AdminFacilitiesPage';

export const Route = createFileRoute('/_admin/admin/fasilitas')({
  component: AdminFacilitiesPage,
});
