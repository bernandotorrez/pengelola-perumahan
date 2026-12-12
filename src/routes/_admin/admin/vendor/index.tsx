import { createFileRoute } from '@tanstack/react-router';
import { AdminVendorsPage } from '@/features/vendors/AdminVendorsPage';

export const Route = createFileRoute('/_admin/admin/vendor/')({
  component: AdminVendorsPage,
});
