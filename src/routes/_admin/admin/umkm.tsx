import { createFileRoute } from '@tanstack/react-router';
import { requireBusinessModerator } from '@/features/umkm/access';
import { AdminBusinessesPage } from '@/features/umkm/AdminBusinessesPage';

export const Route = createFileRoute('/_admin/admin/umkm')({
  beforeLoad: requireBusinessModerator,
  component: AdminBusinessesPage,
});
