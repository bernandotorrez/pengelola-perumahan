import { createFileRoute } from '@tanstack/react-router';
import { AdminMaintenancePage } from '@/features/maintenance/AdminMaintenancePage';

export const Route = createFileRoute('/_admin/admin/maintenance/')({
  component: AdminMaintenancePage,
});
